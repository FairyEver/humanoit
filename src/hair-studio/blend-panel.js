import {button,div,info,readFile,row,section,select,slider,span,toggle,tool} from '../app/ui.js'
import {hairstyleLimit} from '../platform/hairstyles.js'
import {planBlend} from './blend.js'

// A document keeps its own undo stack across panel changes and undo/redo.
// Retain a single recipe there without copying source strands into history.
const sessions=new WeakMap()
export function blendTools(ctx,ui,area){
  const studio=ctx.stage.figure.studio,groom=ctx.s.look.groom,asset=studio.asset
  if(!groom?.strandOnly||!asset?.strandOnly)return
  const owner=ctx.undo??ui,sourceId=studio.assetId??asset
  let state=sessions.get(owner)
  if(state?.sourceId!==sourceId){
    state={sourceId,amount:50,protect:'',finish:false}
    sessions.set(owner,state)
  }
  const groups=groom.lockGroups??[]
  if(!groups.some(g=>g.name===state.protect))state.protect=''
  const status=span('hint'),hint=info(''),file=info('')
  file.style.overflowWrap='anywhere'
  const ready=()=>!ctx.loading&&ctx.s.look.groom===groom&&asset===studio.asset&&studio.root.visible&&
    !ctx.stage.model?.preview&&!ctx.stage.model?.hairPlayback&&sessions.get(owner)===state
  let loading=false
  function remember(other,name){
    state.other=other
    state.name=name
    sync()
  }
  const snapshot=button('快照',()=>{
    if(ready())remember(structuredClone(groom),'快照时的当前形状')
  },'Copy','secondary','将当前发型保留为本次会话的混合来源')
  const open=button('打开 .hair',async()=>{
    if(!ready()||loading)return
    loading=true
    sync()
    try{
      const chosen=await readFile('.hair')
      if(!chosen||!ready()||!box.isConnected)return
      if(chosen.size>hairstyleLimit(false))throw Error('请选择小于 130 MB 的发型文件。')
      const [{readBlendSource},bytes]=await Promise.all([import('./blend-file.js'),chosen.arrayBuffer()])
      if(!ready()||!box.isConnected)return
      remember(readBlendSource(bytes,asset,studio.assetId,groom),chosen.name)
    }catch(error){
      if(ready()&&box.isConnected)ctx.error(error)
    }finally{loading=false;sync()}
  },'Upload','secondary')
  const clear=tool('X','清除混合来源',()=>remember(null,''))
  const protect=select('保护分组',[['','无'],...groups.map(g=>[g.name,g.name])],
    state.protect,v=>{state.protect=v;sync()})
  const amount=slider(ctx,{label:'混合量',min:1,max:100,unit:'%'},()=>state.amount,v=>{state.amount=v})
  const finish=toggle('包含局部质感',state.finish,v=>{state.finish=v;sync()})
  const apply=button('应用混合',()=>{
    if(!ready()||loading||!state.other)return
    try{
      const result=planBlend(asset,groom,state.other,selection(),state.finish)
      ctx.edit(s=>{
        Object.assign(s.look.groom,result.groom)
        studio.refresh()
      },'commit',{panel:true,scene:false})
      if(ctx.s.look.groom?.edits===result.groom.edits){
        if(ctx.motion.active)ctx.motion.refresh()
        ctx.notify('已混合 '+result.changed+' 条引导线。')
      }
    }catch(error){ctx.error(error)}
  },'Blend','primary fill')
  function selection(){
    const ids=new Map(),zones=studio.styled?.zones
    const skip=new Set(groups.find(g=>g.name===state.protect)?.guides)
    for(let id=0;id<(zones?.length??0);id++){
      if(skip.has(id)||ui.zone&&zones[id]!==ui.zone||ui.guideFilter&&!ui.guideFilter.has(id))continue
      ids.set(id,state.amount/100)
    }
    return ids
  }
  let previous
  function sync(){
    const enabled=ready()&&!loading
    const inputs=[enabled,state.other,state.protect,state.finish,ui.zone,ui.guideFilter,studio.styled?.zones]
    if(previous&&inputs.every((v,i)=>v===previous[i]))return
    previous=inputs
    const count=selection().size
    status.textContent=count+' 条引导线'
    file.textContent=state.name||'编辑前请先创建快照，或打开同一发丝的其他保存文件。'
    snapshot.disabled=open.disabled=!enabled
    clear.hidden=!state.other
    clear.disabled=!enabled
    apply.disabled=!enabled||!state.other||!count
    hint.textContent=!count?'没有可用引导线，请检查分区、发束分组和保护设置。':
      '将选中的引导线移向来源。'+(state.finish?' 同时混合挑染强度、局部粗细和发根偏移。':' 保留当前质感。')
  }
  const box=section(ctx,'混合已保存发型',[div('groom-row',snapshot,open,clear),file,
    groups.length>0&&row('保护',protect),amount,finish,hint,apply],false,status)
  area.append(box)
  ctx.watch(sync)
}
