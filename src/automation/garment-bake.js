import {web} from '../platform/host.js'
import {CommandError} from './errors.js'
import {versionOf} from './outfit.js'

// No jobs or receipts enter a save. Only the committed drape travels with
// the garment. A job handle is valid for one grant and one worn instance.
const jobs=new WeakMap()
const messages={
  stale:'服装、姿势或编辑器已更改。重新烘焙前请检查图层。',
  error:'无法烘焙此服装。请检查编辑中的固定点、面板摆放和本地 NeDO 服务。',
  cancelled:'烘焙已取消。未应用新的垂坠效果。'
}

function report(ctx,item,job){
  const {id}=item
  const applied=!!item.drape&&item.visible&&ctx.s.look.clothing!==false&&!!ctx.clothing.baked(id,{currentPose:true})
  const current=applied?'baked':item.drape?'stale':'idle'
  const status=job?.status==='baked'&&(!applied||item.drape!==job.drape)?'stale':job?.status??current
  const result={id,version:versionOf(ctx),status,applied,
    progress:status==='baked'?100:job?.progress??0}
  if(job)result.job=job.id
  if(messages[status])result.message=messages[status]
  if(job&&status==='baked'){
    if(job.backend)result.backend=job.backend
    if(Number.isFinite(job.movementMm))result.movementMm=job.movementMm
  }
  return result
}

export function run(ctx,name,args,{signal,transfer}){
  const {s,origin,clothing}=ctx
  if(s.engine!=='epic')throw new CommandError('请选择 MetaHuman 角色以烘焙服装。')
  const item=s.wardrobe?.items.find(i=>i.id===args.id)
  if(!item?.pattern)throw new CommandError('请从 humanoit_list_outfit 中选择一个穿着的缝合纸样。')
  const prior=jobs.get(item)
  const current=prior&&prior.transfer===transfer&&prior.origin===origin?prior:null
  if(args.job&&args.job!==current?.id)throw new CommandError('未知的服装烘焙。请按图层 id 检查状态。')
  if(name==='humanoit_garment_bake_status'){
    // A manual rebake can replace a completed assistant job in the same tab.
    const latest=args.job||current?.status==='baking'||current?.drape===item.drape
    return report(ctx,item,latest?current:null)
  }
  if(name==='humanoit_cancel_garment_bake'){
    if(current?.status!=='baking')throw new CommandError('此服装烘焙已不再运行。')
    current.cancel.abort()
    return report(ctx,item,current)
  }
  if(name!=='humanoit_bake_garment')throw new CommandError('未知的服装烘焙命令。')
  if(versionOf(ctx)!==args.version)throw new CommandError('穿搭已更改。请重新读取 humanoit_list_outfit。')
  if(!item.visible||s.look.clothing===false)throw new CommandError('烘焙前请显示服装。')
  if(clothing.baking)throw new CommandError('请等待布料烘焙完成。')
  if(ctx.motion?.active||ctx.motion?.dynamic||ctx.motion?.baking||clothing.pattern||ctx.footLift?.active)
    throw new CommandError('烘焙前请停止动画并退出 Pattern 或足部检查。')
  if(!item.pattern.pins.length&&!item.pattern.panels.some(panel=>panel.points.some(point=>point.pin)))
    throw new CommandError('烘焙前请为纸样添加固定点或固定边缘。')
  if(!web&&typeof location!=='undefined'&&!['127.0.0.1','localhost','[::1]'].includes(location.hostname))
    throw new CommandError('请打开本地编辑器以使用服装求解器。')

  const cancel=new AbortController()
  const job={id:crypto.randomUUID(),status:'baking',progress:0,cancel,origin,transfer,drape:item.drape}
  const lifetime=AbortSignal.any(transfer?[signal,transfer,cancel.signal]:[signal,cancel.signal])
  lifetime.throwIfAborted()
  jobs.set(item,job)
  const stop=()=>{job.status='cancelled'}
  lifetime.addEventListener('abort',stop,{once:true})
  // Keep the editor command channel available for status and cancellation.
  // Internal exceptions can include native paths. Only report fixed messages.
  clothing.bakeGarment(item,{
    signal:lifetime,
    progress(value){
      if(Number.isFinite(value))job.progress=Math.max(job.progress,Math.min(99,Math.round(value)))
    },
    valid:()=>!lifetime.aborted&&ctx.origin===origin&&ctx.s===s&&versionOf(ctx)===args.version&&
      !ctx.comparing&&!ctx.hairPreview&&!clothing.pattern&&!clothing.hasDraft()&&!ctx.footLift?.active&&
      !ctx.motion?.baking&&!document.querySelector('dialog[open]:not(.hw-root)')
  }).then(result=>{
    if(lifetime.aborted)return
    job.status=result.status
    if(result.status==='baked'){
      job.drape=item.drape
      job.backend=result.stats.backend
      job.movementMm=result.stats.meanMovementMm
    }
  }).catch(()=>{if(!lifetime.aborted)job.status='error'})
    .finally(()=>lifetime.removeEventListener('abort',stop))
  return report(ctx,item,job)
}
