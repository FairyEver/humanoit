import {writeCharacterFile} from '../epic/package-writer.js'
import {confirmExport} from './download.js'
import './conform.css'
import {slots} from '../conform/topology.js'
import {readGeometry} from '../conform/geometry.js'
import {preparePart,inferSlot,commitConform,neutralFrame} from '../conform/apply.js'
import {attr,div,span,icon,button,tool,toggle,select,info,readFile,download,slug,fmt} from './ui.js'

const fmtCount=n=>n.toLocaleString('en-US')
const waitPaint=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
const labels={combined:'54,412',body:'30,455',head:'24,049',teeth:'4,246',eyeLeft:'770',eyeRight:'770'}
export async function conformDialog(ctx,modal,first){
  if(ctx.s.engine!=='epic')return ctx.notify('请切换到 MetaHuman 体形以贴合模板。')
  const {main,dialog,close}=modal('贴合网格',{cls:'conform-window'})
  const opts={useRotations:true,estimateJoints:false,byUV:true,units:'auto',replaceMesh:true,joints:'fit',translation:true,rotation:true,scale:true,fitPose:false,fitCombinedHead:true,isolate:false}
  const files={},parts={},problems={}
  const list=div('conform-parts'),settings=div('conform-options'),status=attr(div('conform-status'),{role:'status','aria-live':'polite'})
  const preview=div('conform-feedback')
  const run=button('贴合',apply,'Check','primary')
  const cancel=button('取消',close,'','secondary')
  const save=button('模板网格',()=>guard(async()=>{
    if(!await confirmExport())return message('已取消下载。')
    const {bytes,suffix,type}=await writeCharacterFile(ctx,'templates')
    if(!await download(bytes,slug(ctx.s.name)+suffix,type))return message('已取消下载。')
    message('已保存六个中性 OBJ 网格（单位：厘米）。')
  },'正在准备中性模板…'),'Download','secondary')
  const subtitle=info('在 3D 工具中编辑中性模板，然后在此打开对应的 OBJ 或 GLB。请保持其多边形布局。')
  let busy=false,unmatched=first
  const custom=button('拓扑不同？打开自定义网格',()=>{
    const input=unmatched??files.combined?.file??files.body?.file
    close();ctx.customMesh(input)
  },'ScanLine','link')
  const controls=div('conform-matching',
    toggle('按 UV 匹配顶点',true,on=>{opts.byUV=on;refresh()}),
    div('conform-unit',span('','OBJ 单位'),select('OBJ 单位',[['auto','自动'],['cm','厘米'],['m','米'],['mm','毫米']],opts.units,id=>{opts.units=id;refresh()},'slim')))
  const footer=div('modal-bottom',save,div('conform-actions',cancel,run))
  main.append(subtitle,custom,controls,list,settings,preview,status,footer)
  dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault()})
  const x=dialog.querySelector('.modal-top button')
  function message(label,err=false){
    status.textContent=label
    status.classList.toggle('issue',err)
  }
  function lock(on){
    busy=on
    for(const el of [controls,list,settings,footer,x])el.inert=on
    dialog.classList.toggle('in-progress',on)
    dialog.setAttribute('aria-busy',String(on))
  }
  async function guard(fn,title){
    if(busy)return
    lock(true);message(title)
    try{
      await waitPaint()
      await fn()
    }catch(e){message(e.message||'无法贴合此模板。',true)}
    finally{lock(false);run.disabled=!valid()}
  }
  async function apply(){
    if(!valid())return
    await guard(async()=>{
      await commitConform(ctx,parts,opts,message)
      close()
    },'正在检查中性贴合…')
  }
  function valid(){
    return Object.keys(parts).length>0&&!Object.keys(problems).length&&!(parts.combined&&parts.body)
      &&(!opts.isolate||!!parts.head)&&(opts.replaceMesh||opts.joints!=='keep')
  }
  async function choose(slot,file){
    file??=await readFile('.obj,.glb')
    if(!file)return
    await guard(async()=>{
      if(!slot||slot==="combined"||slot==="body")unmatched=file
      const mesh=await readGeometry(file)
      slot??=await inferSlot(mesh,file.name)
      if(slot==='combined')clear('body')
      if(slot==='body')clear('combined')
      files[slot]={file,mesh};unmatched=null
      await inspect()
    },'正在读取 '+file.name+'…')
  }
  function clear(slot){
    delete files[slot];delete parts[slot];delete problems[slot]
  }
  const refresh=()=>guard(inspect,'正在检查对应关系…')
  async function inspect(){
    for(const [slot,{mesh}] of Object.entries(files)){
      try{
        parts[slot]=await preparePart(ctx.runtime.root,mesh,slot,opts)
        delete problems[slot]
      }catch(e){problems[slot]=e.message;delete parts[slot]}
    }
    redraw()
  }
  function drawOptions(){
    const body=parts.body||parts.combined
    const hasHead=parts.head||parts.combined&&opts.replaceMesh&&opts.fitCombinedHead
    const widgets=[]
    if(!parts.head||!body)opts.isolate=false
    if(!body){opts.joints='fit';opts.replaceMesh=true}
    if(body){
      if(!body.rig||opts.fitPose)if(opts.joints==='import')opts.joints='fit'
      const rows=[['fit','从网格贴合'],['keep','保留当前绑定']]
      if(body.rig&&!opts.fitPose)rows.splice(1,0,['import','使用 GLB 绑定'])
      const editing=div('conform-row',
        toggle('目标为 A 姿势',!opts.fitPose,on=>{opts.fitPose=!on;redraw()}),
        div('conform-unit',span('','关节'),select('身体关节',rows,opts.joints,id=>{opts.joints=id;redraw()},'slim')))
      const replace=div('conform-row',
        toggle('替换身体网格',opts.replaceMesh,v=>{opts.replaceMesh=v;redraw()}),
        parts.combined&&!parts.head&&opts.replaceMesh?toggle('从完整网格贴合面部',opts.fitCombinedHead,v=>{opts.fitCombinedHead=v;redraw()}):null,
        parts.head?toggle('将头部从身体分离',opts.isolate,v=>{opts.isolate=v;redraw()}):null)
      widgets.push(editing,replace)
      if(opts.joints==='fit'||body.rig&&opts.fitPose)widgets.push(div('conform-row',
        opts.joints==='fit'&&toggle('估计手部和足部关节',opts.estimateJoints,v=>opts.estimateJoints=v),
        body.rig&&opts.fitPose&&toggle('使用 GLB 关节旋转',opts.useRotations,v=>opts.useRotations=v)))
      if(opts.fitPose)widgets.push(info('关节化贴合可恢复中性身体。若角色已绑定，请尽量导出其静止姿势。'))
    }
    if(hasHead){
      const axes=['translation','rotation','scale'],axisLabels={translation:'平移',rotation:'旋转',scale:'缩放'}
      const group=div('conform-row',span('conform-tag','对齐头部'))
      for(const key of axes){
        const box=toggle(axisLabels[key],opts[key],v=>{opts[key]=v;redraw()})
        if(key!=='translation'&&!opts.translation){box.querySelector('input').disabled=true;box.classList.add('unavailable')}
        group.append(box)
      }
      widgets.push(group)
      if(!opts.translation)widgets.push(info('对齐已关闭。头部、牙齿和眼睛必须已与面部模板处于同一坐标系。'))
    }else if(parts.eyeLeft||parts.eyeRight||parts.teeth)widgets.push(info('分离的眼睛和牙齿会独立对齐到当前头部。'))
    settings.replaceChildren(...widgets)
    settings.hidden=widgets.length===0
  }
  function redraw(){
    list.replaceChildren()
    for(const [slot,label] of Object.entries(slots)){
      const p=parts[slot],name=files[slot]?.file.name
      const from=attr(button(name||'选择文件',()=>choose(slot),name?'FileBox':'Plus','conform-pick'),{'aria-label':'选择'+label+'网格'})
      if(name)from.title=name
      const stats=p?fmtCount(p.count)+' 点'+(p.split?' · '+fmtCount(p.split)+' 连接':''):labels[slot]+' 点'
      const item=div('conform-part'+(problems[slot]?' invalid':p?' ready':''),
        span('conform-label',icon(p?'Check':problems[slot]?'TriangleAlert':slot==='combined'?'PersonStanding':slot==='body'?'UserRound':slot.includes('eye')?'Eye':slot==='teeth'?'Smile':'ScanFace',15),label),
        span('conform-count',stats),from,name&&tool('X','清除'+label,()=>{clear(slot);redraw()}))
      if(p)item.title=(p.byUV?'UV · ':'')+p.mode+' · '+p.spans.map(x=>fmt(x,2)).join(' × ')+' cm'
      item.ondragover=e=>{e.preventDefault();e.stopPropagation();item.classList.add('drag-over')}
      item.ondragleave=()=>item.classList.remove('drag-over')
      item.ondrop=e=>{e.preventDefault();e.stopPropagation();item.classList.remove('drag-over');if(e.dataTransfer.files[0])choose(slot,e.dataTransfer.files[0])}
      list.append(item)
    }
    drawOptions()
    const selected=Object.values(parts)
    const bad=Object.entries(problems)[0]
    preview.replaceChildren()
    if(bad)message(slots[bad[0]]+' · '+bad[1],true)
    else if(!selected.length)message('请选择一个完整角色或一个或多个独立部件。')
    else if(!valid())message('请选择要替换的身体网格或关节。',true)
    else{
      const p=parts.combined||parts.body||parts.head||selected[0]
      const dim=p.spans.map(x=>fmt(x,2)).join(' × ')+' cm'
      preview.append(span('conform-tag','边界'),span('',dim))
      message(selected.length+' 个部件匹配 · '+(opts.byUV?'UV 和面已验证':'点顺序和面已验证'))
    }
    run.disabled=!valid()
  }
  redraw()
  if(first)await choose(null,first)
}
export async function convertFixed(ctx){
  const current=neutralFrame(ctx)
  const p=Float32Array.from(current.restPositions,x=>x*100)
  const part={slot:'combined',positions:p}
  await commitConform(ctx,{combined:part},{fitPose:false,replaceMesh:true,joints:'keep',fitCombinedHead:false},msg=>ctx.dom.busy.textContent=msg)
}
