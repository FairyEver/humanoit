import {CommandError} from './errors.js'
import {availablePins,readPins} from '../conform/scan-pins.js'
import {commands} from './fit-protocol.js'

const previews=new WeakMap()
export function cleanup(ctx){previews.delete(ctx)}

function check(ctx,item,store,signal){
  signal.throwIfAborted()
  if(item.origin!==ctx.origin||item.folder!==store.id||item.state!==ctx.s||item.snapshot!==JSON.stringify(ctx.snapshot())){
    cleanup(ctx)
    throw new CommandError('角色或项目文件夹已更改。请重新运行拟合。')
  }
}

async function fit(ctx,args,store,signal,progress){
  cleanup(ctx)
  const {file,axis='auto',units='auto',heightCm=0,turn=0,variant='combined',fitFace=variant==='combined'}=args
  if(variant==='body'&&fitFace)throw new CommandError('拟合面部请选择 combined。')
  const item={origin:ctx.origin,folder:store.id,state:ctx.s,snapshot:JSON.stringify(ctx.snapshot())}
  const [{readScan,measureScan},{registrationDefaults,buildTarget},{fitCustom,releaseCustomFit,customKeypoints}]=await Promise.all([
    import('../conform/read-scan.js'),import('../conform/custom-target.js'),import('../conform/custom/index.js')
  ])
  signal.throwIfAborted()
  let keypoints
  if(args.keypoints){
    try{keypoints=readPins(args.keypoints,availablePins(customKeypoints,variant))}
    catch{throw new CommandError('请从“自定义网格 → 点”中为所选布局使用唯一模板点。body 不包含头部地标。')}
  }
  const source=await store.readMesh(file,item.folder).catch(()=>{
    throw new CommandError('请在已授权的项目文件夹中选择不超过 256 MB 的现有 OBJ 或 GLB。')
  })
  const mesh=await readScan(source,{signal,onProgress:progress})
  if(mesh.format==='GLB'&&units!=='auto')throw new CommandError('GLB 使用米。请将 units 保持为 auto。')
  const b=ctx.runtime.root
  const target=buildTarget(b,mesh,null,{...registrationDefaults(),variant,up:axis,units,height:heightCm,turn})
  try{
    item.fit=await fitCustom(b,target.positionsCm,target.triangles,{
      signal,variant,fitFace,keypoints,onProgress:({stage,iteration,total})=>progress(stage+' · '+iteration+' / '+total)
    })
  }finally{await releaseCustomFit(b)}
  const result=item.fit,d=result.diagnostics
  if(!result.reconstructedPositionsCm.every(Number.isFinite)||!result.positions.every(Number.isFinite))
    throw new CommandError('无效的拟合。请检查输入坐标和姿势。')
  progress('正在检查表面距离…')
  const q=await measureScan(result.reconstructedPositionsCm,target,signal,b.triangles)
  check(ctx,item,store,signal)
  const report=commands.humanoit_fit_mesh.outputSchema.parse({
    fitId:crypto.randomUUID(),axis:target.up,units:mesh.format==='GLB'?'m':({1:'cm',100:'m',0.1:'mm'})[target.unit],
    heightCm:target.cm,faceFitted:!!result.face,
    initialRmsMm:d.initial.rmsMm,fittedRmsMm:d.fit.rmsMm,finalRmsMm:d.reconstructed.rmsMm,
    ...(keypoints&&{keypointCount:d.keypoints,pinRmsMm:d.reconstructed.pinRmsMm}),
    gaps:{rmsMm:q.rms,p95Mm:q.p95,maxMm:q.mm[q.worst],over5mm:q.above5,samples:q.count},
    ...(q.reverseGaps&&{reverseGaps:q.reverseGaps})
  })
  item.fitId=report.fitId
  previews.set(ctx,item)
  ctx.notify('网格预览 · RMS '+report.finalRmsMm.toFixed(2)+' mm · 拟合 → 扫描最大 '+report.gaps.maxMm.toFixed(2)+' mm'+
    (q.reverseGaps?' · 扫描 → 拟合采样最大 '+q.reverseGaps.maxMm.toFixed(2)+' mm':'')+' · 未应用任何更改。')
  return report
}

async function apply(ctx,{fitId},store,signal,progress){
  const item=previews.get(ctx)
  if(!item||fitId!==item.fitId)throw new CommandError('请使用本会话最新的 fitId，或重新运行拟合。')
  const {commitCustomBody}=await import('../conform/apply.js')
  const guard=()=>check(ctx,item,store,signal)
  guard()
  await commitCustomBody(ctx,item.fit,1,progress,guard)
  cleanup(ctx)
  return {fitId,applied:true,faceFitted:!!item.fit.face}
}

export async function run(ctx,name,args,{signal,progress}){
  if(ctx.s.engine!=='epic')throw new CommandError('自定义拟合需要 MetaHuman 身体模型。')
  if(ctx.s.rig)throw new CommandError('拟合前请先移除动画绑定。')
  if(ctx.motion?.active)throw new CommandError('拟合前请先停止运动播放。')
  const {projectStore}=await import('../app/project-catalog.js')
  signal.throwIfAborted()
  if(!projectStore||projectStore.connected===false)
    throw new CommandError('请在“打开”或“另存为”中选择并授权项目文件夹。')
  const preview=name==='humanoit_fit_mesh'
  const result=await ctx.task(preview?'正在读取自定义网格…':'正在应用拟合身份…',async()=>{
    try{
      return await (preview?fit:apply)(ctx,args,projectStore,signal,message=>{
        ctx.dom.busy.textContent=message
        progress(message)
      })
    }catch(e){
      if(e instanceof CommandError)return e
      throw e
    }
  })
  if(result instanceof CommandError)throw result
  if(!result)throw new CommandError('无法完成拟合。请查看编辑器中的详细信息。')
  return result
}
