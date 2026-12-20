import {hasClothing} from '../clothing/visibility.js'
import {presetThumbnail as thumbnail} from './project-catalog.js'
import {viewportProperties} from './viewport-properties.js'
import {editorFrame,sections,tabs} from './frame.js'
import {projectBar} from './nixie/project-bar.js'
import {coffeeButton} from './nixie/coffee.js'
import {isRigged,blocksRigEdit,lockMessage} from '../rig/schema.js'
import {lockedPanel,rigPanel} from './rig-panel.js'
import {eyePanel} from './eye-panel.js'
import {previewToolbar} from './preview-toolbar.js'
import {previewDiagnostics} from './preview-diagnostics.js'
import {navigation} from './nixie/navigation.js'
import {filterFields} from './nixie/panels.js'
import {setPref} from './preferences.js'
import {bindColors} from './nixie/color.js'
import {bindSkinFields} from './nixie/stepper.js'
import {$,all,h,div,span,attr,button,tool,pressed,choose,select,toggle,icon,info,titleRow} from './ui.js'
import {presetsFor,engines,poseChoices} from './models.js'
import {labelOf} from './storage.js'
import {bodyParams,bodyBlend,customBody,surveyPanel} from './body-panel.js'
import {partsPanel,posePanel,stylePanel} from './parts.js'
import {headPanel} from './face-panel.js'
import {tTab,tSub,tCrop,tResetLabel} from '../i18n/zh-CN.js'
export function pages(ctx){
  const epic=ctx.s.engine==='epic'
  return {
    Body:epic?['Params','Sculpt','Blend','Measure']:['Params','Blend'],
    Face:['Shape','Precision','Transform','Sculpt','Blend','Features','Expression','Measure'],
    Eyes:['Iris','Optics','Shape','Motion','Presets'],
    Hair:['Hairstyle','Brows & lashes'],
    Hands:['Shape','Pose','Measure'],Feet:['Shape','Pose','Measure'],
    Style:epic?['Skin','Makeup','Materials','Textures','Scene']:['Skin','Scene'],
    Clothing:epic?['Outfit','Library']:['Outfit'],
    Dynamics:['Load','Ring','Probe','Material'],Animation:['Library','Voice','Contacts','Bake'],
    Pose:epic?['Preview','Posture','Motion','Skeleton','Rigging']:['Preview','Skeleton']
  }
}
export {thumbnail}
export const libraryOverlay=()=>matchMedia('(max-width:760px) and (orientation:landscape)').matches
export function shell(ctx){
  const {root,nav,header,stage,editor,presets,presetPane,gallery,inspector,shade,layout}=editorFrame(ctx)
  ctx.inspector=inspector
  ctx.pickerCleanups=[]
  const projects=projectBar(ctx)
  const undo=tool('Undo2','撤销 (⌘Z)',()=>ctx.travel(-1))
  const redo=tool('Redo2','重做 (⇧⌘Z)',()=>ctx.travel(1))
  const save=tool('Save','保存项目 (⌘S)',()=>ctx.files.save(),'top-save')
  const help=tool('CircleHelp','快捷键与帮助',()=>ctx.help(),'top-help')
  const exp=button('导出',()=>ctx.exportMenu(),'Download','primary export')
  projects.root.append(div('main-actions',undo,redo,span('vline'),save,help,exp,coffeeButton()))
  header.replaceChildren(projects.root)
  const host=div('canvas-host');host.id='view'
  const drawer=tool('PanelLeft','切换角色编辑器',()=>ctx.drawer('gallery'),'puck')
  const collapse=tool('ChevronLeft','收起角色编辑器',()=>{
    if(libraryOverlay()){
      ctx.drawer(null)
      drawer.focus()
    }else{
      gallery.classList.add('collapsed')
      setPref('toolsCollapsed',true)
      $('[aria-pressed=true]',nav)?.focus()
    }
  })
  const presetTitle=div('rail-title pg-panel-chrome',h('h2','',icon('Library'),tTab('Presets')),
    div('library-actions',tool('Plus','另存为预设',()=>ctx.save(true),'new-preset')))
  presetPane.prepend(presetTitle)
  // Browsing presets leaves the current preview and tool bindings intact.
  let browsing=false
  function showTool(presets=false){
    browsing=presets
    gallery.classList.remove('collapsed')
    root.classList.remove('no-library','open-inspector')
    setPref('toolsCollapsed',false)
    if(libraryOverlay())root.classList.add('open-gallery')
    syncTool()
  }
  function syncTool(){
    presetPane.hidden=!browsing
    editor.hidden=browsing
    const title=browsing?presetTitle:$('.rail-title',editor)
    if(title)$('.library-actions',title).append(collapse)
    for(const btn of nav.children)pressed(btn,btn.dataset.id===(browsing?'Presets':ctx.tab))
  }
  const props=tool('PanelRight','切换属性检查器',()=>ctx.drawer('inspector'),'puck right-open')
  const rack=div('stage-left floating',drawer)
  const cloth=toggle('显示服装',false,on=>ctx.edit(s=>{s.look.clothing=on},'commit',{panel:ctx.tab==='Clothing'}),'show-clothes')
  const clothBox=$('input',cloth)
  clothBox.setAttribute('aria-label','显示服装')
  const hair=toggle('显示发型',false,on=>ctx.edit(s=>{s.look.showHair=on}),'show-hair')
  const hairBox=$('input',hair)
  hairBox.setAttribute('aria-label','显示发型')
  const fullscreen=tool('Maximize','最大化视口 (Tab)',()=>ctx.maximize(),'puck')
  const camera=tool('Camera','截取 PNG',()=>ctx.capture(),'puck snap')
  const settings=tool('Settings','视口设置',()=>inspector.select(viewportProperties(ctx),{reveal:true}),'puck settings')
  const diagnostics=previewDiagnostics(ctx)
  const top=div('stage-top pg-scene-head',rack,div('stage-right',hair,cloth,ctx.eyes.quick,diagnostics.toggle,settings,camera,fullscreen,props))
  const gizmo=navigation(ctx)
  const comparison=div('compare-box')
  const quick=div('quick-pose')
  const status=div('stage-status')
  const toast=attr(div('toast'),{role:'status','aria-live':'polite'})
  const busy=div('busy');busy.hidden=true
  const viewport=div('viewport',host,gizmo.root,comparison,quick,status,diagnostics.panel,toast,busy)
  stage.append(top,viewport)
  const preview=previewToolbar(ctx,stage,viewport,host,rack)
  const {finder,references,bar}=preview
  shade.onclick=()=>ctx.drawer(null)
  root.replaceChildren(header,layout)
  new ResizeObserver(()=>{
    pressed(drawer,gallery.offsetWidth>0)
    pressed(props,inspector.root.offsetWidth>0)
  }).observe(stage)
  function tabsUI(){
    if(nav.dataset.engine===ctx.s.engine){
      syncTool()
      $('[aria-pressed=true]',nav)?.scrollIntoView({block:'nearest'})
      return
    }
    nav.dataset.engine=ctx.s.engine
    sections(nav,ctx.s.engine,tab=>{
      if(tab==='Presets'||tab===ctx.tab&&(browsing||gallery.classList.contains('collapsed')))showTool(tab==='Presets')
      else ctx.switchTab(tab)
    })
    syncTool()
    $('[aria-pressed=true]',nav)?.scrollIntoView({block:'nearest'})
  }
  function panel(keep=false){
    if(ctx.adding&&finder.active)finder.change()
    finder.close()
    ctx.clothing?.sync()
    viewport.querySelector('.sequence-transport')?.remove()
    ctx.clearHairPanel?.();ctx.clearHairPanel=null
    const offset=keep?$('.fields',editor)?.scrollTop||0:0
    if(ctx.skinInspector){
      ctx.skinInspector.clearView()
      ctx.skinInspector=null
    }
    for(const dispose of ctx.pickerCleanups.splice(0))dispose()
    ctx.watchers=[];ctx.blendDrag=null;ctx.pickRegion=null
    const list=pages(ctx)[ctx.tab]
    if(!list.includes(ctx.sub))ctx.sub=list[0]
    const heading=h('h2','',icon(tabs.find(t=>t[0]===ctx.tab)[1],15),tTab(ctx.tab))
    const scope=ctx.tab==='Hair'?ctx.sub:ctx.tab
    const scopeLabel=ctx.tab==='Hair'?tSub(ctx.sub):tTab(ctx.tab)
    const reset=button('重置 '+scopeLabel,()=>ctx.resetPart(),'RotateCcw','link reset-tab')
    const title=div('rail-title pg-panel-chrome',heading,div('library-actions',reset))
    const destination=span('reset-destination')
    const all=button('重置全部',()=>ctx.resetPart(true),'RotateCcw','link reset-all')
    const savePoint=button('保存',()=>ctx.files.save(),'Save','secondary small save-point','保存项目并设置新的重置点 (⌘S)')
    const checkpoint=div('checkpoint',destination,all,savePoint)
    let previous,previousId
    ctx.watch(()=>{
      const point=ctx.origin
      if(previous===point.state&&previousId===point.id)return
      previousId=point.id
      previous=point.state
      const time=point.updated?new Date(point.updated):null
      destination.textContent='重置到'+tResetLabel(!!time)+(time?' · '+time.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit',hour12:false}):'')
      destination.title=time?'重置将返回 '+time.toLocaleString():'保存以设置新的重置点。刷新会丢弃未保存的更改。'
      reset.title='将'+scopeLabel+'恢复为'+ctx.resetLabel
      all.title='将整个项目恢复为'+ctx.resetLabel+' · 撤销可还原'
    })
    const switcher=list.length>1&&choose(tTab(ctx.tab)+'工具',list.map(id=>[id,tSub(id)]),ctx.sub,key=>ctx.switchSub(key),'subtabs'+(list.length>5?' dense':''))
    if(switcher)switcher.dataset.tab=ctx.tab
    const fields=div('fields')
    const bodyTools={Params:bodyParams,Blend:bodyBlend,Measure:surveyPanel,Sculpt:customBody}
    const fn={Dynamics:()=>ctx.dynamics.panel(),Animation:()=>ctx.motion.panel(),Body:bodyTools[ctx.sub],Face:headPanel,Eyes:eyePanel,Hair:stylePanel,Hands:partsPanel,Feet:partsPanel,Pose:posePanel,Style:stylePanel,Clothing:stylePanel}[ctx.tab]
    const rigPage=ctx.tab==='Pose'&&ctx.sub==='Rigging'
    const locked=blocksRigEdit(ctx.s,ctx.tab,ctx.sub)
    reset.hidden=ctx.tab==='Animation'||rigPage||isRigged(ctx.s)&&['Body','Eyes','Face','Hands','Feet'].includes(ctx.tab)
    fields.append(locked?lockedPanel(ctx):rigPage?rigPanel(ctx):fn(ctx))
    bindSkinFields(fields)
    bindColors(fields)
    const search=filterFields(ctx,fields,keep)
    const controls=(switcher||search)&&div('switcher',switcher,search)
    editor.replaceChildren(title,checkpoint,...(controls?[controls]:[]),fields)
    syncTool()
    const footer=div('rail-footer')
    if(ctx.tab==='Body'&&ctx.s.engine==='epic'){
      const pose=select('姿势',poseChoices(ctx.body.poses),ctx.s.pose,k=>ctx.setPose(k),'slim')
      footer.append(span('footer-label',icon('PersonStanding',16),tTab('Pose')),pose)
    }else if(ctx.tab==='Eyes'){
      footer.append(button('框选双眼',()=>ctx.focus('eyes',true,'both'),'Focus','secondary fill'))
    }else{
      const crop=['Face','Hair'].includes(ctx.tab)?'head':ctx.tab==='Hands'?'hands':ctx.tab==='Feet'?'feet':'full'
      footer.append(button(crop==='full'?'适配全身':'聚焦'+tCrop(crop),()=>ctx.focus(crop),'Focus','secondary fill'))
    }
    editor.append(footer)
    fields.scrollTop=offset
    quick.replaceChildren()
    ctx.refresh()
    ctx.guides?.paint()
  }
  function library(){
    const prevScroll=$('.gallery-scroll',presets)?.scrollTop||0
    const native=ctx.s.engine==='epic'
    const tabs=choose('库',[['browse','浏览'],['saved','已保存']],ctx.collection==='saved'?'saved':'browse',k=>{
      ctx.collection=k==='saved'?'saved':ctx.prevCollection||'studio'
      if(!native&&ctx.collection!=='studio')ctx.collection='studio'
      ctx.query='';library()
    },'library-tabs')
    const choices=div('library-filters',tabs)
    const input=h('input')
    attr(input,{placeholder:'搜索预设',type:'search','aria-label':'搜索预设'})
    input.value=ctx.query||''
    const search=div('search',icon('Search',15),input)
    const scroll=div('gallery-scroll'),grid=div('preset-grid')
    const saveList=ctx.collection==='saved'
    choices.append(search)
    if(!saveList&&isRigged(ctx.s))choices.append(button('管理绑定',()=>ctx.switchTab('Pose',true,'Rigging'),'LockKeyhole','link rig-library-link',lockMessage))
    function render(){
      grid.replaceChildren()
      const list=saveList?ctx.saved.map(p=>({id:p.id,label:p.state.name,img:p.thumb,saved:p})):
        presetsFor(ctx.s.engine).map(k=>({id:k,label:labelOf(k)}))
      for(const {id,label,img,saved} of list){
        if(ctx.query&&!label.toLowerCase().includes(ctx.query.toLowerCase())&&!id.toLowerCase().includes(ctx.query.toLowerCase()))continue
        const pic=div('preset-picture',span('tick-mark',icon('Check',12)))
        const preview=saved?img:thumbnail(id,ctx.s.engine)
        if(preview){
          const photo=attr(h('img'),{alt:'',loading:'lazy',draggable:false})
          photo.onerror=()=>photo.remove()
          photo.src=preview
          pic.prepend(photo)
        }
        const btn=pressed(attr(h('button','preset',pic,span('preset-name',label)),{'aria-label':label,title:label}),saveList?ctx.saveId===id:ctx.s.preset===id&&!ctx.s.attachments.body)
        if(!saved&&isRigged(ctx.s)){btn.disabled=true;btn.title=lockMessage}
        btn.dataset.key=id
        btn.onclick=()=>ctx.loadCard(id,saved)
        const shell=div('preset-wrap',btn)
        if(saved||native){
          const options=tool('Ellipsis',saved?'管理 '+label:label+' 选项',e=>open(e.currentTarget),'saved-tools'+(saved?'':' card-tools'))
          const open=anchor=>saved?ctx.savedMenu(anchor,saved):ctx.presetMenu(anchor,id)
          options.setAttribute('aria-haspopup','menu')
          shell.append(options)
          shell.oncontextmenu=e=>{e.preventDefault();open(options)}
        }
        grid.append(shell)
      }
      if(!grid.childElementCount)grid.append(div('empty',icon('Folder',24),span('',ctx.query?'无匹配项':'暂无已保存项目'),!ctx.query&&button('保存此项目',()=>ctx.save(true),'Plus','secondary small')))
    }
    input.oninput=()=>{ctx.query=input.value;render()}
    render()
    scroll.append(grid)
    const footer=div('library-bottom')
    const options=ctx.presetChoices()
    if(!options.some(x=>x[0]===ctx.compareKey)){
      if(ctx.comparing)options.unshift([ctx.compareKey,labelOf(ctx.compareKey)])
      else ctx.compareKey=options[0]?.[0]
    }
    if(ctx.comparing)footer.append(select('对比对象',options,ctx.compareKey,v=>ctx.compare(v),'slim'))
    if(options.length)footer.append(pressed(button(ctx.comparing?'结束对比':'对比',()=>ctx.compare(ctx.comparing?null:ctx.compareKey),'Columns2','secondary fill'),ctx.comparing))
    footer.append(button('导入',()=>ctx.importAny(),'Upload','link fill'))
    if(ctx.s.engine==='epic')footer.append(tool('Scan','贴合网格',()=>ctx.conformMesh(),'conform-link'))
    presets.replaceChildren(choices,scroll,footer)
    scroll.scrollTop=prevScroll
    $('button[aria-pressed=true].preset',grid)?.scrollIntoView({block:'nearest'})
  }
  function update(){
    preview.sync()
    pressed(settings,inspector.selection?.key==='viewport')
    props.classList.toggle('has-selection',!!inspector.selection)
    props.title=inspector.selection?'属性 · '+inspector.selection.title:'切换属性检查器'
    projects.update()
    undo.disabled=!ctx.undo.length&&!ctx.pending
    redo.disabled=!ctx.redo.length
    ctx.eyes.quick.hidden=ctx.s.engine!=='epic'
    const {look}=ctx.s
    hair.hidden=ctx.s.engine!=='epic'||!!ctx.hairPreview
    const covered=look.clothing!==false&&look.head&&look.head!=='none'
    hairBox.disabled=look.hair==='none'||!!covered
    hairBox.checked=!hairBox.disabled&&look.showHair!==false
    hair.title=look.hair==='none'?'请先在“发型”中选择发型':covered?'头饰遮挡了发型':'显示或隐藏当前发型'
    clothBox.disabled=!hasClothing(ctx.s)
    clothBox.checked=!clothBox.disabled&&look.clothing!==false
    cloth.title=clothBox.disabled?'请先在“服装”中添加或显示服装':'显示或隐藏当前穿搭'
    comparison.replaceChildren()
    if(ctx.comparing)comparison.append(span('floating',ctx.s.name),button(labelOf(ctx.compareKey),()=>ctx.compare(null),'X','floating'))
    status.textContent=isRigged(ctx.s)?'已绑定':ctx.s.engine==='momentum'?'Momentum':ctx.fixed?'固定体形':(ctx.s.custom||ctx.s.detail.breasts||ctx.s.detail.glutes)&&ctx.tab==='Body'?'Creator + 雕刻':''
    status.hidden=ctx.comparing||!status.textContent
    pressed(drawer,gallery.offsetWidth>0)
    pressed(props,inspector.root.offsetWidth>0)
    const pose=$('select[aria-label="姿势"]',editor)
    if(pose){
      if(ctx.s.pose==='sitting'&&!pose.querySelector('option[value="sitting"]')){
        pose.add(attr(new Option(ctx.body.poses.sitting,'sitting'),{hidden:'',disabled:''}))
      }
      pose.value=ctx.s.pose
    }
  }
  function updateView(){
    gizmo.update()
    preview.update()
    pressed(fullscreen,root.classList.contains('maximized'))
  }
  return {root,preview,diagnostics,finder,references,stage,host,layout,nav,editor,gallery,showTool,bar,header,toast,busy,tabsUI,panel,library,update,updateView}
}
