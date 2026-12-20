import {curlPanel} from './curl-panel.js'
import {button,info,readFile,section,slider,span} from '../app/ui.js'
import {fitFields,fitShape} from './fit-shape.js'
import {previewShape} from './lock-shape.js'
import {boxButton} from './fit-box.js'
import {commitShape} from './shape-stroke.js'

// Preview on the existing motion texture during a drag. Only the release
// refits followers, settles contacts and creates a history checkpoint.
export function fitTools(ctx,ui,area,signal){
  const {stage}=ctx,studio=stage.figure.studio,groom=ctx.s.look.groom
  const status=span('hint')
  const playing=()=>stage.model?.preview||stage.model?.hairPlayback
  const ready=()=>!signal.aborted&&!ctx.loading&&ctx.s.look.groom===groom&&
    studio.view&&studio.root.visible&&!studio.source?.visible&&!playing()
  let drag=null,pointer
  function reset(){
    if(!drag)return
    const {view}=drag
    drag=null
    if(view===studio.view&&!playing())studio.stop()
    studio.brush(false)
    stage.render()
  }
  function apply(values,phase){
    if(!ready()){reset();return}
    try{
      const stroke=fitShape(studio.styled,values,ui)
      if(phase==='drag'){
        if(!drag){
          studio.stop()
          studio.brush(true)
          drag={view:studio.view}
        }
        drag.values=values
        previewShape(studio,stroke)
        stage.render()
        return
      }
      if(phase==='end'&&(!drag||drag.view!==studio.view))return reset()
      reset()
      if(!stroke){
        if(Object.values(values).some(Boolean))ctx.notify('此选区内没有可移动的引导线，请检查分区和发束分组。')
        return
      }
      ctx.edit(s=>{commitShape(s.look.groom,stroke);studio.refresh()},'commit',{scene:false})
      if(ctx.motion.active)ctx.motion.refresh()
    }catch(error){reset();ctx.error(error)}
  }
  const fields=fitFields.map(([key,label,min,max,unit])=>slider(ctx,{label,min,max,unit},
    ()=>drag?.values?.[key]??0,(v,phase)=>apply({[key]:v},phase),{disabled:()=>!ready()}))
  const load=button('应用贴合文件',async()=>{
    try{
      const file=await readFile('.json')
      if(!file||!ready())return
      if(file.size>8192)throw Error('请选择较小的形状调整 JSON 文件。')
      apply(JSON.parse(await file.text()),'commit')
    }catch(e){if(!signal.aborted)ctx.error(e)}
  },'Upload','secondary fill')
  ctx.watch(()=>{
    load.disabled=!ready()
    const zones=studio.styled?.zones
    let count=0
    for(let i=0;i<(zones?.length??0);i++)
      if((!ui.zone||zones[i]===ui.zone)&&(!ui.guideFilter||ui.guideFilter.has(i)))count++
    status.textContent=count+' 条引导线'
  })
  const box=section(ctx,'贴合轮廓',[
    boxButton(ctx,signal,apply),
    info('在正视图下，沿对齐照片中的目标头发拖动，以估算宽度、头顶和发梢。选择「全部引导线」可处理整个发型。'),
    info('按分区或发束分组调整当前形状。松开后贴合并重置滑块。按 Esc 取消拖动。'),
    ...fields,load
  ],false,status)
  area.append(box,curlPanel(ctx,ui,ready))
  window.addEventListener('keydown',e=>{
    if(!drag||e.key!=='Escape')return
    e.preventDefault()
    e.stopPropagation()
    reset()
    if(pointer?.target.hasPointerCapture(pointer.pointerId))pointer.target.releasePointerCapture(pointer.pointerId)
    ctx.refresh()
  },{capture:true,signal})
  box.addEventListener('gotpointercapture',event=>{pointer=event},{signal})
  box.addEventListener('lostpointercapture',()=>{pointer=null},{signal})
  box.addEventListener('pointercancel',reset,{capture:true,signal})
  signal.addEventListener('abort',reset,{once:true})
}
