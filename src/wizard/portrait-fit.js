import {packageStatus} from '../platform/packages.js'
import {facePlacement,slot} from '../app/reference-data.js'
import {detect} from '../app/auto-align/detect.js'
import {createView} from '../app/auto-align/features.js'
import {autoAlign} from '../app/auto-align/index.js'
import {fitBrows} from '../app/auto-align/fit-brows.js'
import {fitColors} from '../app/appearance/solve.js'
import {fitLight} from '../app/appearance/fit-light.js'
import {fitPortraitLips} from '../lips/portrait.js'
import {inheritSource} from '../studio/material-slots.js'

const stages=['skin','complexion','eyes','brows','lighting','lips']
const stageNames={skin:'皮肤',complexion:'肤色',eyes:'眼睛',brows:'眉毛',lighting:'光照',lips:'嘴唇'}
function reference(state,imageId,imageUrl){
  const {head,previews}=state.nodes
  if(!state.started||state.paused||!['ready','working','error'].includes(head.status)||
    !['approved','done'].includes(previews.status))throw Error('请先完成预览图，再继续头部节点。')
  const {outputs}=previews
  const id=imageId??outputs['face-front']
  const approved=['face-front','hair-front'].some(key=>outputs[key]===id)
  const supplied=Object.values(state.nodes).some(node=>node.messages.some(m=>m.role==='user'&&m.images.includes(id)))
  if(!id||!Object.hasOwn(state.images,id)||!approved&&(!supplied||Object.values(outputs).includes(id)))
    throw Error('请从你的消息或已批准的面部、发型预览图中选择正面人像。')
  const url=imageUrl(id)
  if(!url?.startsWith('blob:'))throw Error('此本地人像不可用。请检查所选图像。')
  return url
}

function changed(before,after){
  return Object.fromEntries(Object.entries(after).filter(([k,v])=>JSON.stringify(v)!==JSON.stringify(before[k])))
}

// Work against a neutral copy. The live editor owns the render buffers and
// the outer task, while Auto Align's internal edits only touch this copy.
async function solve(ctx,stage,image,signal,step){
  const base=ctx.snapshot()
  base.head.expression={}
  base.head.rawExpression={}
  if(base.head.teeth)delete base.head.teeth.jawOpen
  Object.assign(base.look,{hair:'none',showHair:false,shade:'studio',renderStyle:'realistic'})
  const item=facePlacement(),key=slot('Front',true),layer=document.createElement('div')
  layer.append(image)
  base.attachments[key]=item
  const pair={angle:'Front',key,item:()=>item,layer}
  const local=Object.assign(Object.create(ctx),{
    s:base,loading:false,snapshot:()=>structuredClone(base),
    task:(_label,run)=>run(),edit:write=>write(base),notify(){},draw(){}
  })
  await step('读取正面人像')
  const data=await detect(image,true)
  signal.throwIfAborted()
  if(data.error)throw Error(data.error+'。请使用单人清晰人像。')
  const [a,b,nose]=[33,263,1].map(i=>data.points[i])
  if(!a?.confidence||!b?.confidence||!nose?.confidence||
    !(Math.abs(nose.x-(a.x+b.x)/2)<.25*Math.abs(a.x-b.x)))
    throw Error('请使用双眼和鼻子均可见的正面人像。')

  if(stage==='eyes'){
    const result=await autoAlign(local,[pair],true,'eyes',undefined,{
      temporaryPhotos:true,guard:()=>signal.throwIfAborted(),onProgress:step
    })
    if(!result?.message)throw Error('无法贴合眼睛。请检查正面人像。')
    if(!result.results.some(row=>row.changed))return {message:result.message}
    const {values,anatomy}=base.head
    return {head:changed(ctx.s.head,{values,anatomy}),message:result.message}
  }
  if(stage==='lips'){
    await step('描摹唇部轮廓')
    const {info,look}=await fitPortraitLips(local,image,{shape:false,signal,
      progress:text=>{ctx.dom.busy.textContent=text+' · 按 Esc 取消'}})
    if(info.skipped)return {message:info.warning}
    return {look:changed(base.look,look),message:'已贴合唇部表面。'+(info.warning||'请检查唇角与接触线。')}
  }

  const view=createView(local,pair,data,true,'photo')
  if(!view)throw Error('特征点过少。请使用清晰、居中的正面人像。')
  Object.assign(item,view.measure(ctx.fitIdentity(false,base),'photo').placement)
  const {state,info}=stage==='brows'?await fitBrows(ctx,base,data,step):
    stage==='lighting'?await fitLight(ctx,base,pair,data,step,true):
      await fitColors(ctx,base,pair,data,step,stage==='complexion')
  if(!info.changed)return {message:info.reason}
  const head=stage==='brows'?changed(base.head,{anatomy:state.head.anatomy}):{}
  const look=changed(base.look,state.look)
  const score=Number.isFinite(info.start)&&Number.isFinite(info.end)?
    ' 拟合误差 '+info.start.toFixed(2)+' → '+info.end.toFixed(2)+'。':''
  const review=info.obscured?' 请检查被遮挡的 '+info.obscured+' 侧眉毛。':''
  return {look,head,message:'已贴合'+(stageNames[stage]||stage)+'。'+score+review}
}

export async function fitPortrait({ctx,state,imageUrl,imageId,stage,signal,onProgress}){
  if(!stages.includes(stage))throw Error('请选择人像贴合阶段。')
  const url=reference(state,imageId,imageUrl)
  const {s,origin}=ctx
  if(s.engine!=='epic'||s.rig||!s.head||!ctx.body.head)throw Error('请打开可编辑、未绑定的 MetaHuman 面部。')
  if(['skin','complexion','lips'].includes(stage)&&!inheritSource(s.look))
    throw Error('请启用材质继承以贴合人像表面。')
  const baseline=JSON.stringify(s)
  function guard(){
    signal.throwIfAborted()
    if(ctx.loading||ctx.pending||ctx.comparing||ctx.motion.active||ctx.motion.dynamic)
      throw Error('请完成编辑、停止播放并关闭对比后再贴合。')
    if(ctx.s!==s||ctx.origin!==origin||JSON.stringify(s)!==baseline)
      throw Error('贴合期间项目已变更。请在重试前检查角色。')
  }
  guard()
  const status=await packageStatus(signal).catch(()=>null)
  signal.throwIfAborted()
  if(!status?.installed?.includes('face'))throw Error('请在 设置 → 集成 → 扩展包 中安装面部特征点。')
  const image=new Image()
  image.src=url
  await image.decode().catch(()=>{throw Error('无法打开所选人像。')})
  guard()

  const cancel=new AbortController()
  signal=AbortSignal.any([signal,cancel.signal])
  let last
  async function step(text){
    signal.throwIfAborted()
    ctx.dom.busy.textContent=text+' · 按 Esc 取消'
    if(last===undefined||performance.now()-last>750){
      last=performance.now()
      await onProgress?.(text)
    }
    await new Promise(resolve=>setTimeout(resolve,0))
    signal.throwIfAborted()
  }
  const result=await ctx.task('正在贴合'+(stageNames[stage]||stage)+'…',async()=>{
    function escape(event){
      if(event.key==='Escape'){event.stopImmediatePropagation();cancel.abort()}
    }
    window.addEventListener('keydown',escape,{capture:true})
    try{return await solve(ctx,stage,image,signal,step)}
    catch(error){return {error}}
    finally{
      window.removeEventListener('keydown',escape,{capture:true})
      ctx.draw()
      ctx.stage.render()
    }
  })
  guard()
  if(!result||result.error){
    const message=result?.error?.message
    if(message&&/^(Use |Choose |Align |Enable |Unable |Too |Crop |No clear |[一-鿿])/.test(message)&&!/[/:]/.test(message))
      throw Error(message.slice(0,300))
    throw Error('无法完成'+(stageNames[stage]||stage)+'贴合。请检查正面人像、本地扩展包与 Studio 材质。')
  }
  const {head={},look={},message}=result
  if(!Object.keys(head).length&&!Object.keys(look).length)
    return '未变更 · '+(message||'没有可靠的改进。')
  let applied=false
  ctx.edit(current=>{
    Object.assign(current.head,head)
    Object.assign(current.look,look)
    applied=true
  },'commit',{panel:true,resetFit:stage==='eyes'})
  if(!applied||ctx.s!==s)throw Error('无法应用人像贴合结果。请检查编辑器警告。')
  return (stage==='eyes'?message:message+' 可撤销以恢复。').slice(0,500)
}
