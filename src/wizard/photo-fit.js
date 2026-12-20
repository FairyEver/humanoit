import {packageStatus} from '../platform/packages.js'
import {facePlacement,slot} from '../app/reference-data.js'

export async function fitPhotos({ctx,state,nodeId,imageUrl,signal,onProgress}){
  const face=nodeId==='head'
  const {previews}=state.nodes
  if(!['body','head'].includes(nodeId)||!state.started||state.paused||
    !['working','ready','error'].includes(state.nodes[nodeId].status)||
    !['done','approved'].includes(previews.status))throw Error('请先完成预览图，再继续贴合。')
  const {s,origin}=ctx
  if(s.engine!=='epic'||s.rig||!face&&ctx.fixed)throw Error('请打开可编辑且未绑定的 MetaHuman 项目。')
  if(ctx.pending||ctx.loading||ctx.motion.active||ctx.motion.dynamic)throw Error('请在贴合前停止动态并完成当前编辑。')
  const baseline=JSON.stringify(s)
  function guard(){
    signal.throwIfAborted()
    if(ctx.s!==s||ctx.origin!==origin||ctx.pending||ctx.motion.active||ctx.motion.dynamic)
      throw Error('角色已变更。请在重新贴合前检查当前项目。')
  }
  guard()
  const angles=face?['Front','Left']:['Front','Side','Back']
  const ids=angles.map(angle=>previews.outputs[(face?'face-':'body-')+(angle==='Left'?'side':angle.toLowerCase())])
  if(new Set(ids).size!==ids.length||ids.some(id=>!id||!Object.hasOwn(state.images,id)))
    throw Error('请为每个视角分别提供贴合图像。')
  const urls=ids.map(imageUrl)
  if(urls.some(url=>!url?.startsWith('blob:')))throw Error('这些预览图不可用。请检查已生成的视图。')
  const status=await packageStatus(signal).catch(()=>null)
  guard()
  if(!status?.installed?.includes('face')||!face&&!status.installed.includes('pose'))
    throw Error('请在 设置 → 集成 → 扩展包 中检查'+(face?'面部特征点':'身体和面部特征点')+'。')
  const {autoAlign}=await import('../app/auto-align/index.js')
  const pairs=await Promise.all(angles.map(async(angle,index)=>{
    const image=new Image()
    image.src=urls[index]
    await image.decode().catch(()=>{throw Error('无法打开'+angle.toLowerCase()+'预览图。')})
    const item=face?facePlacement():{height:ctx.stage.figure.geometry.boundingBox.max.y,x:0,y:0,flip:false}
    const layer=document.createElement('div')
    layer.append(image)
    return {angle,key:slot(angle,face),item:()=>item,layer}
  }))
  function unchanged(){
    guard()
    if(ctx.loading||JSON.stringify(s)!==baseline)throw Error('贴合期间项目已变更。请检查后再重试。')
  }
  unchanged()
  let last=0
  const result=await autoAlign(ctx,pairs,face,face?'face':'both',undefined,{
    temporaryPhotos:true,
    // The editor task owns the live rig during the iterative solve.
    guard,beforeCommit:unchanged,
    async onProgress(text){
      if(last&&performance.now()-last<900)return
      last=performance.now()
      await onProgress?.(text)
    }
  })
  signal.throwIfAborted()
  if(!result?.message)throw Error('Auto Align 未能完成。请检查特征点扩展包与编辑器警告。')
  return result.message.slice(0,500)
}
