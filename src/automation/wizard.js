import {CommandError} from './errors.js'
import {apparelHints} from '../wizard/apparel-binding.js'
import {hairStep} from './hair-guidance.js'
import {headStep} from '../wizard/head.js'
import {fitReferences,isFittingBranch} from '../wizard/model.js'
import {workActivity} from '../wizard/status.js'
import {maxEncoded} from './wizard-protocol.js'

// One bounded upload per capture grant, discarded with the paired session.
const transfers=new WeakMap()
function collect(transfer,{wizardId,revision,nodeId,slot,chunk}){
  const {data,offset,mimeType,final}=chunk
  const key=JSON.stringify([wizardId,revision,nodeId,slot,mimeType])
  const pending=offset===0?{key,data:''}:transfers.get(transfer)
  transfers.delete(transfer)
  if(pending?.key!==key||offset!==pending.data.length)
    throw new CommandError('预览上传已更改或被中断。请从偏移 0 重新开始。')
  if(offset+data.length>maxEncoded)throw new CommandError('预览超过 12 MiB。')
  pending.data+=data
  if(final)return {mimeType,data:pending.data}
  transfers.set(transfer,pending)
  return {id:wizardId,revision,nextOffset:pending.data.length}
}

export function previewFile({mimeType,data},slot){
  if(data.length>maxEncoded)throw new CommandError('预览超过 12 MiB。请尝试更小的图像。')
  let bytes
  try{bytes=atob(data)}
  catch{throw new CommandError('无效的图像编码。请从偏移 0 重新开始。')}
  const suffix={'image/png':'png','image/jpeg':'jpg','image/webp':'webp'}[mimeType]
  return new File([Uint8Array.from(bytes,c=>c.charCodeAt(0))],slot+'.'+suffix,{type:mimeType})
}

export async function run(ctx,name,args,options){
  const {wizardCommand}=await import('../wizard/controller.js')
  return dispatchWizard((tool,input,signal)=>wizardCommand(tool,input,signal,ctx,options),ctx,name,args,options)
}

export async function dispatchWizard(command,ctx,name,args,options){
  const {signal,guard,files,transfer=ctx}=options
  guard()
  if(name==='humanoit_wizard_poll'){
    const result=await command(name,args,signal)
    if(!result.state)return result
    // Hints are computed on read. Never change the saved workflow when masking a grant.
    const nodes=files?{...result.state.nodes}:Object.fromEntries(
      Object.entries(result.state.nodes).map(([id,{scanFile,scanId,...node}])=>[id,node]))
    const now=Date.now()
    for(const id of Object.keys(nodes)){
      const referenceViews=fitReferences(nodes,id)
      if(referenceViews)nodes[id]={...nodes[id],referenceViews}
      if(nodes[id].status==='working'){
        const activity=workActivity(nodes[id],now)
        nodes[id]={...nodes[id],activity,agents:activity==='working'?nodes[id].agents:[]}
      }
    }
    await apparelHints(ctx,nodes)
    const hair=hairStep(result.state,files)
    if(hair)nodes.hair={...nodes.hair,nextStep:hair}
    const nextStep=headStep(result.state)
    if(nextStep)nodes.head={...nodes.head,nextStep:!files&&result.state.tripo?
      {label:'需要项目文件权限',action:'请求项目文件访问权限以检查头部扫描。切勿生成替代品。'}:nextStep}
    return {...result,state:{...result.state,nodes}}
  }
  if(name!=='humanoit_wizard_publish')return command(name,args,signal)

  const {wizardId,revision,nodeId,slot,capture}=args
  const current=await command('humanoit_wizard_poll',{wizardId,since:revision},signal)
  guard()
  if(current.revision!==revision)throw new CommandError('向导已更改。发布新预览前请先轮询。')
  // Reuse the existing publish/capture request shape so paired clients can
  // request matched views without renegotiating tools or sending image data.
  if(slot==='fit-preview'){
    if(!isFittingBranch(nodeId)||!capture||args.chunk)
      throw new CommandError('请在 Body、Head、Hair、Clothing 或服装项上使用 fit-preview 和 capture:{}。')
    return command('humanoit_wizard_update',{wizardId,revision,event:{type:'fitPreview',nodeId}},signal)
  }
  const legacyTriptych=slot==='comparison'&&nodeId==='head'&&capture?.angle==='triptych'&&capture.focus==='head'
  if(slot==='comparison'&&isFittingBranch(nodeId)&&!legacyTriptych)
    throw new CommandError('请使用槽位 "fit-preview" 和 capture:{} 进行已批准的正面与左侧对比。三角度头部渲染请使用 "triptych"。')
  let image
  if(capture){
    const controls=await import('./controls.js')
    guard()
    image=(await controls.run(ctx,'humanoit_capture',capture,options)).image
  }else{
    image=collect(transfer,args)
    if(image.nextOffset)return image
  }
  guard()
  const output=legacyTriptych?'triptych':slot
  const event={type:'output',nodeId,slot:output,files:[previewFile(image,output)]}
  return command('humanoit_wizard_update',{wizardId,revision,event},signal)
}
