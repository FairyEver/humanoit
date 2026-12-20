import {preference} from '../app/preferences.js'
import {saveAsset} from '../app/storage.js'
import {settings} from '../hair-studio/curves.js'
import {rootHold} from '../hair-studio/flow.js'
import {encodeAsset,fitDefaults} from '../hair-studio/import.js'
import {setHairStyle} from '../hair-studio/library.js'
import {fitSafeHair} from '../hair-studio/safe-hair.js'
import {hairRequest} from '../hair-studio/service.js'
import {cutBounds} from '../hair-studio/trim.js'
import {companionEnabled} from '../platform/companion.js'
import {reference} from './generation.js'

const connection='打开「发型 → 造型 → 生成」并连接本地发型服务。'
const setup='SAFE-Hair 不可用。请在「发型 → 造型 → 生成」中查看配置与条款。'

// Only the installed local solver can receive this portrait. Avoid copying
// provider errors, task IDs or paths into the shared wizard conversation.
async function request(route,body,signal){
  try{return await hairRequest(route,body,signal)}
  catch(error){
    signal.throwIfAborted()
    if(error.message.startsWith('A SAFE-Hair solve is already running'))throw Error('请等待其他本地 SAFE-Hair 任务完成。')
    throw Error(route==='status'?connection:'本地 SAFE-Hair 失败。请检查「发型 → 生成」，并使用头发完整可见、清晰的正面人像。')
  }
}

function wait(signal){
  signal.throwIfAborted()
  return new Promise((resolve,reject)=>{
    const abort=()=>{clearTimeout(timer);reject(signal.reason)}
    const timer=setTimeout(()=>{signal.removeEventListener('abort',abort);resolve()},1600)
    signal.addEventListener('abort',abort,{once:true})
  })
}

// Match the Hair Studio portrait recipe. Keep the measured pigments when
// supported and preserve the optional edge as a reversible trim suggestion.
function portrait({buffer,edge},radius){
  const {data,color,mapping,pigment}=fitSafeHair(buffer,radius)
  const groom={...settings('custom'),fit:{...fitDefaults,follow:false},strandOnly:true,pending:false,
    density:20000,clump:0,frizz:0,hold:rootHold(data.fibers),renderMode:'strands',width:120,...pigment?.groom}
  if(Number.isFinite(edge)){
    const {min,max}=cutBounds(data)
    const height=Math.round(edge*mapping.scaleY+mapping.originY)
    if(height>min&&height<=max)groom.edgeHeight=height
  }
  return {groom,color:pigment?.color??color,bytes:encodeAsset(data)}
}

export async function fitHair({ctx,state,imageUrl,signal,onProgress}){
  if(!state.allowHair)throw Error('请在贴合前于发型节点启用内部研究发型。')
  const {hair,previews}=state.nodes,id=previews.outputs['hair-front']
  if(!state.started||state.paused||!['ready','working','error'].includes(hair.status)||
    !['done','approved'].includes(previews.status)||!id||!Object.hasOwn(state.images,id))
    throw Error('请先在预览图资源中完成带造型的正面人像，再继续发型节点。')
  const {s,origin}=ctx,studio=ctx.stage?.figure?.studio
  if(s.engine!=='epic'||!studio)throw Error('请先打开 MetaHuman 角色再贴合发型。')
  const key=()=>JSON.stringify([s.look.hair,s.look.groom,s.look.hairColor,s.look.showHair,s.attachments.groom?.id])
  const previous=key()
  const timeout=AbortSignal.timeout(21*60_000)
  signal=signal?AbortSignal.any([signal,timeout]):timeout
  function check(){
    signal.throwIfAborted()
    if(preference('hideResearchHair'))throw Error('仅用于研究的发型已在 设置 → 导出 → 资源用途 中隐藏。请选择库中的发型。')
    if(ctx.s!==s||ctx.origin!==origin||ctx.stage.figure.studio!==studio||previous!==key())
      throw Error('当前项目或发型已变更。请检查角色后重新请求贴合。')
    if(ctx.loading||ctx.hairPreview||ctx.pending||ctx.comparing||ctx.motion?.active||ctx.motion?.dynamic||
      ctx.clothing?.baking||ctx.clothing?.hasDraft()||document.querySelector('dialog[open]:not(.hw-root)'))
      throw Error('请先完成当前编辑或对话框并暂停播放，再应用本地发型。')
  }
  check()
  if(!companionEnabled('hair'))throw Error(connection)
  const status=await request('status',undefined,signal)
  if(!status?.safeHair)throw Error(setup)
  const image=await reference(imageUrl(id),16*1024*1024).catch(()=>{throw Error('无法读取带造型的正面人像。请检查预览图资源。')})
  await onProgress?.('正在本地贴合人像 · SAFE-Hair · 仅限内部非商业研究')
  check()
  const {task}=await request('safe-start',{image},signal)
  if(typeof task!=='string'||!task)throw Error('缺少本地 SAFE-Hair 任务。请检查「发型 → 生成」。')
  const query={task}
  if(status.safeHairSetup?.pigment===1)query.pigment=1
  let result,last
  for(;;){
    signal.throwIfAborted()
    result=await request('safe-poll',query,signal)
    if(result?.buffer instanceof ArrayBuffer)break
    if(typeof result?.stage!=='string')throw Error('本地发型任务无效。请检查「发型 → 生成」。')
    const iteration=result.stage==='fit'&&Number.isInteger(result.iteration)?result.iteration:null
    if(iteration!==null&&iteration!==last)await onProgress?.('SAFE-Hair · 正在贴合发丝 · '+iteration+' / 500')
    last=iteration
    await wait(signal)
  }
  await onProgress?.('正在将发丝绑定到头皮…')
  check()
  let style
  try{style=portrait(result,studio.scalpRadius)}
  catch{throw Error('无法贴合本地发丝。请检查人像与当前头部，前往「发型 → 生成」查看。')}
  const name='向导人像'
  const item=await saveAsset(style.bytes,name).catch(()=>{throw Error('无法保存发型。请检查浏览器存储空间。')})
  // Take the latest snapshot after the solve, preserving parallel edits
  // elsewhere on this character. Never change headwear to reveal the cut.
  check()
  const next=ctx.snapshot()
  setHairStyle(next,{groom:style.groom,color:style.color,item,name})
  next.look.head=s.look.head
  const applied=await ctx.task('正在应用人像发型…',()=>ctx.replace(next,{fit:false,keep:true,id:ctx.saveId}))
  if(!applied)throw Error('无法应用贴合的发型。请检查编辑器警告。')
  return '已应用 SAFE-Hair，仅限内部非商业研究。请在编辑器中检查侧面轮廓、发根与衣领。'
}
