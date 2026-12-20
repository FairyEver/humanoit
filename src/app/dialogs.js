import {assetTerms} from './asset-terms.js'
import {showAbout} from './about.js'
import {settingsDialog} from './settings/dialog.js'
import {legacyDraft,assemblyIncludesProject,projectTypes} from './storage.js'
import {applyStyle,readHairFile} from '../hair-studio/library.js'
import {hairstyleLimit} from '../platform/hairstyles.js'
import {isRigged} from '../rig/schema.js'
import {$,all,div,h,span,attr,icon,button,tool,select,info,titleRow,download,slug,readFile} from './ui.js'
import {engines,faceSettings} from './models.js'
import {stateFor} from './runtime.js'
import {sharedKey,draftKey,parseFace,applyFace,faceDocument,faceJSON} from '../precision/document.js'

import {presetChoices} from './preset-parts.js'
let popup
export function dismiss(){
  if(popup){popup.remove();popup=null}
}
function menu(anchor,choices){
  dismiss()
  const box=attr(div('popover'),{role:'menu'})
  const rect=anchor.getBoundingClientRect()
  const el=[]
  for(const item of choices){
    if(!item){box.append(h('hr'));continue}
    const [name,ic,fn,key,cls]=item
    const b=attr(button(name,()=>{dismiss();fn()},ic,'option '+(cls||'')),{role:'menuitem'})
    if(key)b.append(h('kbd','',key))
    el.push(b);box.append(b)
  }
  popup=box;document.body.append(box)
  box.style.left=Math.max(8,Math.min(rect.left,window.innerWidth-box.offsetWidth-8))+'px'
  box.style.top=Math.max(8,Math.min(rect.bottom+6,window.innerHeight-box.offsetHeight-10))+'px'
  box.onkeydown=e=>{
    if(e.key==='Escape'){e.stopPropagation();dismiss();anchor.focus()}
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){
      e.preventDefault();el[(el.indexOf(document.activeElement)+(e.key==='ArrowUp'?-1:1)+el.length)%el.length].focus()
    }
  }
  el[0]?.focus({preventScroll:true})
}
function modal(title,opts={}){
  dismiss()
  const dialog=attr(h('dialog','window '+(opts.cls||'')),{'aria-label':title})
  const close=()=>{
    opts.onDismiss?.()
    dialog.close()
  }
  const head=div('modal-top',h('h2','',title),tool('X','关闭对话框',close))
  const main=div('modal-main')
  dialog.append(head,main)
  document.body.append(dialog)
  dialog.addEventListener('close',()=>dialog.remove())
  dialog.addEventListener('click',e=>{
    if(e.target!==dialog||dialog.getAttribute('aria-busy')==='true')return
    const {x,y,width,height}=dialog.getBoundingClientRect()
    if(e.clientX<x||e.clientX>x+width||e.clientY<y||e.clientY>y+height)close()
  })
  dialog.showModal()
  return {dialog,main,close}
}
function action(name,description,ico,go){
  return hAction()
  function hAction(){
    const el=h('button','action-row',span('action-icon',icon(ico,19)),span('action-text',h('b','',name),span('',description)),icon('ChevronRight',15))
    el.onclick=go
    return el
  }
}
export function bindDialogs(ctx){
  ctx.showMenu=menu
  ctx.modal=modal
  ctx.importAny=async file=>{
    const state=ctx.s
    file??=await readFile(projectTypes+',.json,.dna,.body,.face,.bin,.zip,.glb,.obj,.hair')
    if(!file)return
    if(/\.hair$/i.test(file.name)){
      if(ctx.loading||state!==ctx.s)return
      if($('dialog.pg-project-launcher[open]'))return ctx.notify('请先打开角色再导入发型。',true)
      if(state.engine!=='epic')return ctx.notify('请切换到 MetaHuman 体形以应用发型。')
      if(ctx.hairPreview)return ctx.notify('导入发型前请先应用或退出当前发型预览。')
      if(file.size>hairstyleLimit(false))return ctx.notify('请选择小于 130 MB 的发型文件',true)
      // Keep parsing and attachment storage inside the library's undoable task.
      return applyStyle(ctx,{load:()=>readHairFile(file)})
    }
    if(/\.glb$/i.test(file.name)&&file.size>128e6&&ctx.s.engine==='epic')return ctx.customMesh(file)
    if(file.size>256e6)return ctx.notify('请选择小于 256 MB 的文件',true)
    if(/\.obj$/i.test(file.name))return ctx.conformMesh(file)
    if(/\.glb$/i.test(file.name))return ctx.chooseGarment(file)
    return ctx.importDocument(file)
  }
  ctx.customMesh=async (file,example=false)=>{
    const {customDialog}=await import('./custom-dialog.js')
    return customDialog(ctx,modal,file,example)
  }
  ctx.conformMesh=async file=>{
    const {conformDialog}=await import('./conform-dialog.js')
    return conformDialog(ctx,modal,file)
  }
  ctx.menu=anchor=>menu(anchor,[
    ['新建项目','FilePlus2',()=>ctx.files.fresh()],
    ['打开项目','FolderOpen',()=>ctx.files.show(),'⌘O'],
    ['导入文件','FileUp',()=>ctx.importAny()],
    ...(ctx.s.engine==='epic'?[['贴合网格…','Scan',()=>ctx.conformMesh()],['自定义网格…','ScanLine',()=>ctx.customMesh()]]:[]),
    null,
    ['重命名项目…','FileText',()=>ctx.renameProject()],
    ['保存项目','Save',()=>ctx.files.save(),'⌘S'],
    ['另存为…','Copy',()=>ctx.files.save(true),'⇧⌘S'],
    ['下载项目','FileDown',()=>ctx.downloadProject()],
    ...(ctx.files.recovery.copy?[['下载恢复副本','History',()=>ctx.downloadProject(ctx.files.recovery.copy)]]:[]),
    ['关闭项目','X',()=>ctx.files.close()],
    ...(legacyDraft()?[['将旧草稿作为副本打开','History',()=>ctx.recoverDraft()]]:[]),
    null,
    ['设置','Settings',()=>ctx.preferences(),'⌘,'],
    ['切换体形引擎','SwitchCamera',()=>ctx.changeEngine()],
    ['快捷键与帮助','CircleHelp',()=>ctx.help(),'?'],
    /* About Humanoit */ ['关于 Humanoit','Info',showAbout]
  ])
  ctx.presetMenu=(anchor,id)=>menu(anchor,[
    ['打开预设','FolderOpen',()=>ctx.loadCard(id)],
    ...presetChoices(ctx,id),
    ...(ctx.s.preset!==id?[null,['对比','Columns2',()=>ctx.compare(id)]]:[])
  ])
  ctx.savedMenu=(anchor,item)=>menu(anchor,[
    ['打开','FolderOpen',()=>ctx.loadCard(item.id,item)],
    ...presetChoices(ctx,item.id,item),
    ['下载','Download',()=>ctx.downloadProject(item.state)],
    null,['删除已保存副本','Trash2',()=>{
      const {main,close}=modal('删除已保存副本？')
      main.append(info('当前草稿将保持打开。“'+item.state.name+'”的已保存副本将从此浏览器中移除。'),
        div('modal-bottom',button('取消',close,'','secondary'),button('删除副本',()=>{close();ctx.deleteSaved(item)},'Trash2','primary danger')))
    },'','danger']
  ])
  ctx.preferences=page=>settingsDialog(ctx,page)
  ctx.help=()=>{
    const {main}=modal('Humanoit 编辑器使用说明')
    const table=div('key-list')
    for(const [action,key] of [['平移','拖动预览'],['环绕','拖动坐标轴控件或按住 Alt 拖动'],['缩放','滚轮 / 双指缩放'],['坐标轴控件','点击坐标轴以对齐视角'],['轴向视图','1 正面 · 3 侧面 · 7 顶面'],['对侧视图','Shift + 1 / 3 / 7'],['切换投影','5'],['适配全身','F'],['查找控件','I · 悬停或点按模型 · Esc 退出'],['转盘','Space'],['最大化视口','Tab'],['编辑标记深度','Shift + 拖动'],['固定雕刻点','Alt + 点击'],['调整数值','拖动 · 按住 Shift 精调'],['输入数值','点击数字'],['重置单个滑块','点击 ↺ 或双击标签'],['重置分区','重置 体形、面部 等'],['重置全部修改','重置全部 · 撤销可还原'],['撤销与重做','⌘Z  ·  ⇧⌘Z'],['保存项目','⌘S'],['另存为…','⇧⌘S'],['打开项目','⌘O'],['设置','⌘,']])
      table.append(div('line',span('',action),h('kbd','',key)))
    main.append(table,info('体形参数是目标值。固定后，你在编辑其他维度时该目标仍保持生效。贴合结果可能与目标值不同。可在 设置 → 体形范围 中扩展目标范围。'),
      info('保存会为所有滑块设置重置点。在首次保存之前，重置使用初始状态。另存为会在 ~/Humanoit/Projects 中创建一个独立文件。'),
      info('在 Studio 中关闭“显示服装”可查看素色连体模型。选择 Clay 可获得单色模型。你的穿搭仍会保留。使用“打开项目”可查找工作区文件和浏览器保存。'))
  }
  ctx.changeEngine=()=>{
    const {main,close}=modal('选择体形引擎')
    for(const [key,name] of Object.entries(engines))main.append(action(name,key==='epic'?'MetaHuman 体形、面部、绑定与衣橱':'Momentum 参数化体形与姿势预览',key==='epic'?'UserRound':'PersonStanding',async()=>{
      close()
      if(key!==ctx.s.engine)ctx.task('正在准备模型…',()=>ctx.replace(stateFor(undefined,key),{newProject:true,tab:'Body',sub:'Params'}))
    }))
    main.append(info('切换引擎会打开一个新项目。撤销可返回当前项目。'))
  }
  ctx.importPrecision=async json=>{
    if(ctx.s.engine!=='epic')throw Error('请先打开 MetaHuman 体形。')
    await ctx.body.head.enableCreator()
    const doc=parseFace(json,ctx.body.head)
    const state=ctx.snapshot()
    applyFace(state,doc);state.head={...faceSettings(),...state.head}
    delete state.attachments.face
    await ctx.replace(state,{tab:'Face',sub:'Precision'})
    ctx.notify('已应用 '+doc.name)
  }
  ctx.faceFiles=()=>{
    const {main,close}=modal('面部文件')
    main.append(action('导入面部','在当前角色上打开 .face 或 .face.json 文件','FileUp',()=>{close();ctx.importAny()}))
    for(const [label,key] of [['已保存面部',sharedKey],['面部草稿',draftKey]]){
      let doc
      try{doc=JSON.parse(localStorage.getItem(key))}catch{}
      if(doc?.head)main.append(action(label,doc.name,'ScanFace',()=>{close();ctx.task('正在应用面部…',()=>ctx.importPrecision(doc))}))
    }
    main.append(action('下载面部','可编辑的精确点、造型与颜色','Download',()=>{
      close();download(faceJSON(faceDocument(ctx.s.head,ctx.s.look,ctx.s.name)),slug(ctx.s.name)+'.face.json','application/json')
    }))
    main.append(info('面部修改会随角色一起保存。使用“导入”可加载 .face.json 文件。'))
  }
  ctx.chooseGarment=(file,slot='outer')=>{
    const {main,close}=modal('贴合服装')
    let fit='auto'
    main.append(info(file.name),
      ctx.s.engine==='epic'?div('scan-import-links',
        button('贴合自定义角色',()=>{close();ctx.customMesh(file)},'ScanLine','link'),
        button('贴合模板',()=>{close();ctx.conformMesh(file)},'Scan','link')):div(''),
      div('stack',
      titleRow('层级'),select('服装层级',{outer:'外层',bottom:'下装',head:'头饰'},slot,v=>slot=v),
      titleRow('贴合'),select('服装贴合方式',{auto:'贴合区域',anchor:'与模板对齐'},fit,v=>fit=v),
      info('请使用内嵌 GLB。已对齐的网格应符合以米为单位的中性 A 姿势。')),
      div('modal-bottom',button('取消',close,'','secondary'),button('贴合服装',()=>{close();ctx.addGarment(slot,file,fit)},'Shirt','primary')))
  }
  ctx.exportMenu=()=>{
    if(ctx.hairPreview)return ctx.notify('导出前请先应用或退出当前发型预览。')
    const {main,close}=modal('导出 '+ctx.s.name,{cls:'export-window'})
    const save=(name,description,ico,fn)=>main.append(action(name,description,ico,()=>{close();fn()}))
    const send=kind=>()=>ctx.task('正在准备导出…',async()=>{
      const {exportAsset}=await import('./export.js')
      await exportAsset(ctx,kind)
    })
    const size=button(ctx.resolution+' px',()=>{
      ctx.preferences('textures').addEventListener('settings-saved',updateSize)
    },'Settings','secondary')
    const updateSize=()=>size.lastChild.textContent=ctx.resolution+' px'
    size.setAttribute('aria-label','贴图设置')
    main.append(div('line atlas',span('','每块贴图尺寸'),size),assetTerms(ctx))
    save('可编辑项目','包含本地资源的 Humanoit 文件','FileBox',()=>ctx.downloadProject())
    save('绑定模型','包含当前姿势与可见衣橱的 GLB','PersonStanding',send('glb'))
    if(ctx.s.engine==='epic'){
      save('游戏就绪 GLB','中性 A 姿势 · 52 根 Mixamo 骨骼 · 51 个面部形态','Waypoints',send('game'))
      if(isRigged(ctx.s))save('动画绑定','包含在 姿势 → 绑定 中所选动画片段的中性 GLB','Bone',send('animation'))
      else save('构建动画绑定','在 姿势 → 绑定 中合并体形与面部','Bone',()=>ctx.switchTab('Pose',true,'Rigging'))
    }
    save('表面模型','包含当前姿势的 OBJ 网格','Box',send('obj'))
    if(ctx.clothing?.instances().length)main.append(info('GLB 导出会包含可见服装，每个顶点最多四个蒙皮权重。实时布料仅保留在 Humanoit 中。'))
    if(ctx.s.engine==='epic'){
      main.append(titleRow('Creator 状态'))
      save('体形状态','固定点、造型与关节偏移 · .body','Ruler',send('bodyState'))
      save('面部状态','区域、雕刻细节与标记 · .face','ScanFace',send('faceState'))
      main.append(info('使用“导入”可将任一文件应用到当前角色。另一部分保持不变。'))
      main.append(titleRow('装配'))
      save('模板网格','包含原始面与 UV 的六个中性 OBJ 部件','Scan',send('templates'))
      save('本地装配',assemblyIncludesProject(ctx.s)?
        'GLB、体形与面部状态、测量数据及可编辑造型':
        'GLB、体形与面部状态及测量数据。如需保留导入来源，请单独保存项目。',
        'Archive',send('assembly'))
    }
    if(ctx.s.engine==='epic'){
      main.append(titleRow('贴图'))
      save('材质贴图','面部与体形的 PNG 贴图 · UV 瓦片 1001 与 1002','Layers',send('maps'))
      save('面部贴图','基础色、法线、粗糙度、腔体与遮蔽','ScanFace',send('faceMaps'))
    }
    main.append(titleRow('参考'))
    if(ctx.s.engine==='epic')save('可编辑面部','Humanoit 面部设置与精确点','FileJson2',()=>{
      download(faceJSON(faceDocument(ctx.s.head,ctx.s.look,ctx.s.name)),slug(ctx.s.name)+'.face.json','application/json')
    })
    save('测量数据','包含生效固定点、目标、贴合结果与滑块范围的 CSV','FileSpreadsheet',send('csv'))
    save('视口图像','当前相机视角的 PNG','Camera',()=>ctx.capture())
    main.append(info('使用可编辑项目可保留完整绑定、导入来源与衣橱设置。'))
  }
  ctx.events=()=>{
    window.addEventListener('pointerdown',e=>{if(popup&&!popup.contains(e.target))dismiss()},true)
    window.addEventListener('resize',dismiss)
    // Graph controls and dialogs handle their own keys first. Keep them out
    // of the viewport, clothing and other workspace shortcuts on window.
    document.addEventListener('keydown',e=>{
      if(!ctx.closeWizard)return
      e.stopPropagation()
      if((e.ctrlKey||e.metaKey)&&['s','o'].includes(e.key.toLowerCase()))e.preventDefault()
      if(e.key!=='Escape'||e.defaultPrevented||e.isComposing||e.repeat||ctx.loading)return
      if($('dialog[open],.pg-floating-panel:popover-open'))return
      if(popup)dismiss()
      else ctx.closeWizard()
    })
    window.addEventListener('keydown',e=>{
      const cmd=e.ctrlKey||e.metaKey,k=e.key.toLowerCase()
      if(ctx.loading||$('dialog[open],.pg-floating-panel:popover-open')){
        if(cmd&&(k==='s'||k==='o'))e.preventDefault()
        return
      }
      if(cmd&&k===','){e.preventDefault();ctx.preferences();return}
      const editing=e.target.matches('input,textarea,select,[contenteditable]')
      if(cmd&&(k==='s'||k==='o')){
        e.preventDefault()
        if(editing)e.target.blur()
        dismiss()
        if(k==='s')ctx.files.save(e.shiftKey)
        else ctx.files.show()
        return
      }
      if(!popup&&!cmd&&ctx.dom.preview.shortcut(e))return
      if(editing&&!e.target.matches('input[type=range]'))return
      if(cmd&&(k==='z'||k==='y')){e.preventDefault();ctx.travel(e.shiftKey||k==='y'?1:-1);return}
      if(editing||cmd||e.altKey||e.repeat)return
      if(k==='escape'){
        if(popup){dismiss();return}
        if(ctx.motion.active||ctx.motion.loading){ctx.motion.cancelPreview();return}
        if(ctx.adding){ctx.adding=false;ctx.panel(true);return}
        if(ctx.dom.root.classList.contains('maximized'))ctx.maximize()
        else if(ctx.dom.root.matches('.open-gallery,.open-inspector'))ctx.drawer(null)
        else if(ctx.inspector.selection)ctx.inspector.select(null)
      }else if(k==='?')ctx.help()
    })
    window.addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault()})
    window.addEventListener('drop',e=>{
      if(!e.dataTransfer.files.length)return
      e.preventDefault()
      if(!ctx.closeWizard&&!$('dialog[open]'))ctx.importAny(e.dataTransfer.files[0])
    })
  }
}
