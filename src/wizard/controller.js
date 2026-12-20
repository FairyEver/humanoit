import {isApparel} from './apparel.js'
import {bindApparel,ensureApprovedOutfit} from './apparel-binding.js'
import {CommandError} from '../automation/errors.js'
import {projectStore} from '../app/project-catalog.js'
import {captureBranchId,checkSubmission,createWizard,fitReferences,isBranchReview,previewsComplete,reduceWizard,restoreBranchDecisions} from './model.js'
import {loadWizard,saveWizard} from './storage.js'
import {generate,generationPlan} from './generation.js'
import {checkHeadOrder} from './head.js'
import {scan,saveScan} from './scan.js'

// The browser is the only writer. User and MCP edits share a queue, but long
// provider requests run outside it so feedback and pause remain available.
let state,opening,restored=false,tail=Promise.resolve()
const listeners=new Set(),jobs=new Map(),urls=new Map(),blobs=new Map()
export const subscribe=fn=>{listeners.add(fn);return ()=>listeners.delete(fn)}
export const snapshot=()=>state
export const imageUrl=id=>urls.get(id)||''
export function downloadScan(id){
  const file=blobs.get(id)
  if(!file)return
  const link=document.createElement('a')
  link.href=imageUrl(id)
  link.download=file.name||'scan.glb'
  link.click()
}
function enqueue(fn){
  const result=tail.then(fn)
  tail=result.catch(()=>{})
  return result
}
function show(next,added){
  const kept=new Set(Object.keys(next.images))
  for(const node of Object.values(next.nodes))if(node.scanId)kept.add(node.scanId)
  for(const [id,url] of urls)if(!kept.has(id)){
    URL.revokeObjectURL(url)
    urls.delete(id)
    blobs.delete(id)
  }
  for(const [id,file] of added)if(kept.has(id)){
    blobs.set(id,file)
    urls.set(id,URL.createObjectURL(file))
  }
  state=next
  for(const listener of listeners)listener()
  return next
}
function interruptionSummary(node){
  const warning='请求已中断。请在重试前检查项目和已提交的任务。'
  return node.summary?(warning+' 最后更新 · '+node.summary).slice(0,500):warning
}
function interrupted(node){
  delete node.job
  node.summary=interruptionSummary(node)
  if(node.status==='paused')node.resumeStatus='error'
  else node.status='error'
}
async function commit(next,added=new Map()){
  const used=new Set()
  for(const node of Object.values(next.nodes)){
    for(const id of Object.values(node.outputs))used.add(id)
    for(const message of node.messages)for(const id of message.images)used.add(id)
  }
  next.images=Object.fromEntries([...used].map(id=>[id,next.images[id]]))
  const stopped=[]
  for(const [id,job] of jobs){
    const node=next.nodes[id]
    if(next.id!==state.id||!node?.job||next.paused||node.status==='paused'||
      (job.grant&&!next[job.grant])){
      if(node?.job)interrupted(node)
      stopped.push(id)
    }
  }
  // Provider choices belong to this wizard. Research hair is a tab-only opt-in.
  await saveWizard(state??null,{...next,allowHair:false},added)
  for(const id of stopped){
    const job=jobs.get(id)
    jobs.delete(id)
    job.controller.abort()
  }
  return show(next,added)
}

async function attach(before,event,added){
  const images={...before.images},ids=[]
  for(const file of event.files){
    if(!['image/png','image/jpeg','image/webp'].includes(file.type)||!file.size||file.size>12*1024*1024)
      throw Error('请选择 PNG、JPEG 或 WebP 图像，每张不超过 12 MB。')
    const bytes=new Uint8Array(await file.slice(0,12).arrayBuffer())
    const signature=String.fromCharCode(...bytes)
    const mime=signature.startsWith('\x89PNG\r\n\x1a\n')?'image/png':
      signature.startsWith('\xff\xd8\xff')?'image/jpeg':
      signature.startsWith('RIFF')&&signature.endsWith('WEBP')?'image/webp':null
    if(file.type!==mime)throw Error('文件与图像格式不匹配。')
    const bitmap=await createImageBitmap(file).catch(()=>null)
    if(!bitmap)throw Error('无法解码此图像，请选择其他文件。')
    const pixels=bitmap.width*bitmap.height
    bitmap.close()
    if(pixels>48e6)throw Error('请选择不超过 48 百万像素的图像。')
    const id=crypto.randomUUID()
    images[id]={id,mimeType:file.type,name:file.name.slice(0,200)}
    ids.push(id)
    added.set(id,file)
  }
  return reduceWizard({...before,images},{...event,images:ids,time:Date.now()})
}
async function fresh(){
  let next=createWizard()
  const added=new Map()
  if(import.meta.env.DEV&&import.meta.env.VITE_WIZARD_TEMPLATE==='local'){
    const response=await fetch('/api/humanoit/wizard/template',{headers:{'X-Humanoit':'wizard'},cache:'no-store'})
    if(!response.ok)throw Error('无法读取本地贴合模板。')
    const file=new File([await response.blob()],'fitting-template.png',{type:'image/png'})
    next=await attach(next,{type:'template',files:[file]},added)
  }
  return commit(next,added)
}
export const newWizard=()=>enqueue(fresh)
const jobLock=id=>'humanoit.wizard.jobs.'+id

// Earlier versions could finish the sheet and leave it running or unlock
// fitting without review. Recover that decision only before fitting has begun.
function restorePreviewDecision({nodes}){
  const node=nodes.previews
  if(!['ready','working','done'].includes(node.status)||node.job||node.rejectedOutputs||
    !previewsComplete(node))return false
  // Old rejections only recorded this summary. Keep the decision even after
  // a worker replaces the summary with its next progress report.
  if(node.summary==='Changes requested'||node.summary==='已请求修改'){
    if(node.status==='done')return false
    node.rejectedOutputs=node.outputs
    return true
  }
  const downstream=Object.values(nodes).filter(n=>n!==node&&n!==nodes.ideation)
  if(downstream.some(n=>!['locked','ready'].includes(n.status)||n.job||n.scanId||n.summary||
    n.agents.length||Object.keys(n.outputs).length||n.id.startsWith('apparel-')))return false
  for(const child of downstream)child.status='locked'
  node.status='review'
  node.summary||='请在贴合前审核这十个视角。'
  return true
}

// Called inside the write queue by both the dialog and a reconnected assistant.
// Only the dialog can create a new workflow. Never touch a different wizard.
async function restore(wizardId,signal){
  const stored=await loadWizard()
  signal?.throwIfAborted()
  if(!stored||wizardId!==undefined&&stored.state.id!==wizardId)return
  const next={instructionsCopied:false,...stored.state,allowHair:false}
  // Agent progress survives a reload. Only a job owned by a lost editor
  // needs intervention, and replaying one could bill or edit a second time.
  const pending=Object.values(next.nodes).filter(node=>node.job)
  const previewChanged=restorePreviewDecision(next)
  const branchChanged=restoreBranchDecisions(next)
  if(previewChanged||branchChanged||pending.length){
    async function recover(){
      signal?.throwIfAborted()
      for(const node of pending)interrupted(node)
      next.revision++
      await saveWizard(stored.state,next)
    }
    if(navigator.locks)await navigator.locks.request(jobLock(next.id),{ifAvailable:true},lock=>{
      if(!lock)throw new CommandError('此新建角色向导正在另一个标签页中运行。请在该编辑器中查看进度。')
      return recover()
    })
    else await recover()
  }
  restored=true
  return show(next,stored.blobs)
}
export function openWizard(){
  if(state)return Promise.resolve(state)
  return opening??=enqueue(async()=>state||await restore()||fresh()).finally(()=>opening=null)
}
async function apply(event,signal){
  const {nodeId,type}=event
  if(jobs.has(nodeId)&&!['pause','message','reply','restart'].includes(type))
    throw Error('请等待此请求完成，或先将其暂停。')
  const added=new Map()
  const next=event.files?.length?await attach(state,event,added):
    reduceWizard(state,{...event,time:Date.now()})
  signal?.throwIfAborted()
  return commit(next,added)
}
export const dispatch=event=>enqueue(()=>apply(event))

// This action is intentionally absent from the MCP event schema. The artist
// can accept the visible draft without supplying any reviewer credentials.
export function approveApparel(ctx,shown,event){
  return enqueue(async()=>{
    const node=state.nodes[event.nodeId]
    if(shown.id!==state.id||shown.revision!==state.revision||!node||
      !['acceptDraft','approve'].includes(event.type))throw Error('请先检查最新的服装对比图。')
    if(['assembly','result'].includes(node.id)&&event.type==='approve'){
      await ensureApprovedOutfit(ctx,state.nodes)
      return apply(event)
    }
    if(!isApparel(node.id))throw Error('请选择一件服装或服装节点。')
    if(!node.apparel&&event.type==='approve')return apply(event) // pending pre-evidence review
    return apply(await bindApparel(ctx,state.nodes,event))
  })
}

// Only captures made here can populate protected proof slots. A Dynamic
// solve can take minutes. Leave feedback, pause and cancellation available
// while it runs and discard the result on a concurrent edit.
async function apparelCapture(name,args,signal,ctx,options){
  const {wizardId,revision,nodeId,feature,referenceRoi}=args.wizard
  const detail=name==='humanoit_capture_garment_detail'
  const kind=detail?(args.lighting==='sweep'?'light':'detail'):'motion-'+args.angle
  const request={type:'apparelProof',nodeId,feature,kind}
  async function check(){
    signal.throwIfAborted()
    options.guard()
    const node=state?.nodes[nodeId]
    if(!node||state.id!==wizardId||state.revision!==revision||state.paused||node.job||
      !['ready','working','error'].includes(node.status))
      throw new CommandError('新建角色向导已变更。请先轮询并检查当前服装，再进行采集。')
    const a=node.apparel
    if(!a?.maker||!a.layerIds.length||detail&&(!a.layerIds.includes(args.id)||!a.features.includes(feature))||
      !detail&&!a.motion)
      throw new CommandError('请使用当前 apparelBrief 指定的图层、特性和证据类型。')
    const event=await bindApparel(ctx,state.nodes,request)
    if(event.stamp!==a.stamp)throw new CommandError('服装已变更。请先发布新的 fit-preview。')
    return event
  }
  try{
    await enqueue(check)
    const {previewFile}=await import('../automation/wizard.js')
    let result,meta
    if(detail){
      const {captureGarmentDetail}=await import('../automation/garment-capture.js')
      const refs=fitReferences(state.nodes,nodeId)
      const ref=blobs.get(args.angle==='front'?refs?.front:refs?.side)
      result=await captureGarmentDetail(ctx,args,options,ref)
      meta={layerId:args.id,angle:args.angle,cameraKey:result.cameraKey,roi:result.roi,referenceRoi:referenceRoi??result.roi}
    }else{
      const {checkGarmentMotion}=await import('../automation/controls.js')
      result=await checkGarmentMotion(ctx,args,options.guard,options.progress)
      meta={angle:args.angle,backend:result.backend,routine:result.routine,times:result.times}
    }
    const file=previewFile(result.image,kind)
    return await enqueue(async()=>{
      const event=await check()
      const added=new Map()
      const next=await attach(state,{...event,meta,files:[file]},added)
      await check()
      await commit(next,added)
      const {image,...metadata}=result
      return {...metadata,id:wizardId,revision:next.revision}
    })
  }catch(error){
    if(error.constructor===Error)throw new CommandError(error.message)
    throw error
  }
}

// Take the comparison in the same serialized operation as the handoff. The
// caller can request review, but cannot supply or overwrite its evidence.
async function submitComparison(ctx,event,options){
  const {nodeId}=event
  if(event.type!=='compare')checkSubmission(state,event)
  const ids=fitReferences(state.nodes,nodeId)
  const reference={front:blobs.get(ids?.front),side:blobs.get(ids?.side)}
  if(!reference.front||!reference.side)throw Error('请检查已通过的正面和侧面参考图。')
  const {signal,guard,progress}=options
  const {origin,s}=ctx
  const lastEdit=ctx.undo?.at(-1)
  function check(){
    guard()
    signal.throwIfAborted()
    if(ctx.origin!==origin||ctx.s!==s||ctx.undo?.at(-1)!==lastEdit||ctx.loading||ctx.pending)
      throw Error('准备对比图时角色已发生变化。准备好后请重新提交。')
  }
  check()
  progress?.('正在采集正面和侧面以供审核…')
  const [{captureBranch},{comparisonSheet}]=await Promise.all([
    import('../automation/review-capture.js'),import('./comparison.js')
  ])
  check()
  const target=captureBranchId(nodeId)
  const result=await captureBranch(ctx,target,options)
  check()
  const file=await comparisonSheet({nodeId:target,reference,result,signal})
  const added=new Map()
  const next=await attach(state,{...event,files:[file]},added)
  if(event.stamp&&(await bindApparel(ctx,state.nodes,event)).stamp!==event.stamp)
    throw new CommandError('采集期间服装已变更。请重新检查贴合。')
  check()
  return commit(next,added)
}

// Old projects can have a completed pass without a comparison. An explicit
// click takes the current editor views rather than guessing at load time.
export function compareExisting(ctx,shown,nodeId){
  return enqueue(()=>{
    const node=state.nodes[nodeId]
    if(shown.id!==state.id||state.paused||!node?.legacyReview||node.status!=='review')
      throw Error('请先检查当前审核，再进行对比。')
    return submitComparison(ctx,{type:'compare',nodeId},{signal:new AbortController().signal,guard(){},progress(){}})
  })
}

// Only the explicit Approve action can launch a paid job from the graph.
// Merely opening, restoring, polling or enabling Tripo never starts one.
export function approveViews(ctx,shown){
  return enqueue(async()=>{
    if(state.id!==shown.id||state.revision!==shown.revision)
      throw Error('预览图已变更。请在通过前审核当前视角。')
    const signal=ctx.assistant.scanSignal
    const approved=await apply({type:'approve',nodeId:'previews'})
    if(!approved.tripo||approved.nodes.head.status!=='ready'||!signal||signal.aborted)return approved
    try{return await begin({type:'scan',nodeId:'head'},signal,ctx)}
    catch(error){
      if(jobs.has('head'))throw error
      return apply({type:'progress',nodeId:'head',status:'error',summary:error.message.slice(0,500)})
    }
  })
}

const grants={generate:'allowGeneration',scan:'tripo',fitHair:'allowHair',fitPhotos:null,fitPortrait:null}
function begin(event,signal,ctx){
  const {nodeId,type}=event
  const edits=type==='fitHair'||type==='fitPhotos'||type==='fitPortrait'
  if(jobs.has(nodeId))throw Error('请等待当前请求完成。')
  checkHeadOrder(state,event)
  if(edits){
    if(type==='fitHair'&&!state.allowHair)throw Error('请让用户在发型节点中启用内部研究发型。')
    if(Array.from(jobs.values()).some(job=>job.edits))throw Error('请等待当前编辑器贴合完成。')
  }else if(type==='scan'){
    if(!state.tripo)throw Error('请先在新建角色向导中启用 Tripo。')
    if(!projectStore||projectStore.connected===false)throw Error('扫描前请先连接项目文件夹。')
  }else{
    if(!state.allowGeneration)throw Error('请先在新建角色向导中启用 Nano Banana。')
    generationPlan({...event,state})
  }
  const name=event.job||type
  const summary=edits?'正在贴合 '+(event.stage||nodeId)+'…':type==='scan'?'正在准备 Tripo 扫描…':'正在生成 '+name+'…'
  const next=reduceWizard(state,{type:'progress',nodeId,summary})
  next.nodes[nodeId].job=name
  const controller=new AbortController()
  const job={controller,edits,grant:grants[type],signal:AbortSignal.any([controller.signal,signal])}
  // Hold a shared lock from the first persisted job marker through the last
  // write. Other nodes may run in parallel, but a duplicate tab cannot mistake
  // a live request for one abandoned on reload. Acknowledge only its start.
  return new Promise((resolve,reject)=>{
    async function start(){
      signal.throwIfAborted()
      const current=await commit(next)
      jobs.set(nodeId,job)
      resolve(current)
      try{await runJob(current,event,job,ctx)}
      catch{
        if(jobs.get(nodeId)!==job)return
        jobs.delete(nodeId)
        ctx.notify('无法保存新建角色向导结果。请检查浏览器存储并重新加载后再继续。',true)
      }
    }
    const work=navigator.locks?navigator.locks.request(jobLock(next.id),{mode:'shared',signal},start):start()
    work.catch(reject)
  })
}
async function runJob(start,event,job,ctx){
  const {nodeId}=event,{signal}=job
  const options={...event,state:start,imageUrl,signal}
  const scanId=crypto.randomUUID()
  const onProgress=summary=>enqueue(async()=>{
    if(jobs.get(nodeId)!==job||signal.aborted)return
    await commit(reduceWizard(state,{type:'progress',nodeId,summary}))
  })
  let outputs,file,scanFile,failure,summary
  try{
    signal.throwIfAborted()
    if(job.edits){
      const {origin,s}=ctx
      const fit=event.type==='fitHair'?(await import('./local-hair.js')).fitHair:
        event.type==='fitPortrait'?(await import('./portrait-fit.js')).fitPortrait:(await import('./photo-fit.js')).fitPhotos
      signal.throwIfAborted()
      if(ctx.origin!==origin||ctx.s!==s)throw Error('项目已变更。请在贴合前检查当前编辑器。')
      summary=await fit({...options,ctx,onProgress})
      await ctx.files?.recovery?.flush()
    }else if(event.type==='scan'){
      const folderId=projectStore.id
      file=await scan({...options,scanId,onProgress})
      scanFile=await saveScan(file,projectStore,folderId,signal)
    }else outputs=await generate(options)
  }catch(error){failure=error}
  return enqueue(async()=>{
    if(jobs.get(nodeId)!==job)return
    const added=new Map()
    let next=state
    try{
      if(failure)throw failure
      signal.throwIfAborted()
      if(job.edits){
        summary=summary||'贴合已应用。请在编辑器中检查角色。'
      }else if(event.type==='scan'){
        summary=nodeId==='head'?'头部网格已就绪。请标记七个特征点并贴合表面。':'扫描模型已可供对比'
        added.set(scanId,file)
        next=reduceWizard(next,{type:'scanned',nodeId,scanId,scanFile})
      }else for(const [slot,output] of Object.entries(outputs))
        next=await attach(next,{type:'output',nodeId,slot,files:[output]},added)
      signal.throwIfAborted()
      const review=nodeId==='previews'&&previewsComplete(next.nodes.previews)
      next=reduceWizard(next,{type:'progress',nodeId,status:review?'review':'working',
        summary:review?'请在贴合前审核这十个视角。':summary||'已生成 '+event.job})
    }catch(error){
      added.clear()
      const summary=signal.aborted?interruptionSummary(state.nodes[nodeId]):
        error instanceof TypeError?'连接失败。请在重试前检查服务提供商历史记录。':error.message.slice(0,500)
      next=reduceWizard(state,{type:'progress',nodeId,status:'error',summary})
    }
    if(!failure&&event.type==='fitPortrait'&&next.nodes.head.status==='working'){
      const head=next.nodes.head
      head.portraitStages=[...new Set([...(head.portraitStages||[]),event.stage])]
    }
    delete next.nodes[nodeId].job
    await commit(next,added)
  })
}

// Link an authorized Private Projects mesh to this exact wizard. The saved
// thumbnail identifies the current attempt across pauses and branch resets.
// Keep solver tokens, mesh paths and large reports out of the chat history.
export function trackHead(wizardId,file){
  let imageId=state?.nodes.head.outputs['scan-view']
  function check(){
    const node=state?.nodes.head
    if(!state||state.id!==wizardId||state.paused||jobs.has('head')||
      !['ready','working','error'].includes(node.status)||node.outputs['scan-view']!==imageId)
      throw new CommandError('请先轮询当前新建角色向导，并等待头部节点就绪后再使用此预览。')
    if(node.scanFile&&node.scanFile!==file)
      throw new CommandError('请使用此新建角色向导的 head.scanFile。如果扫描模型已变更，请获取新的概览。')
  }
  check()
  return {
    check,
    show:(image,signal)=>enqueue(async()=>{
      check()
      const added=new Map()
      const next=await attach(state,{type:'output',nodeId:'head',slot:'scan-view',files:[image]},added)
      signal.throwIfAborted()
      const head=next.nodes.head
      head.scanFile=file
      delete head.surface
      head.summary='3D 概览已就绪。请检查七个特征点。'
      await commit(next,added)
      imageId=head.outputs['scan-view']
    }),
    measured:(result,signal)=>enqueue(async()=>{
      check()
      signal.throwIfAborted()
      const {samples,alignmentRmsMm,addedPoints,motion,safetyFlags,final}=result
      const report={samples,alignmentRmsMm,addedPoints,blinkSteps:motion.steps,
        motionFlags:motion.flags.length,safetyFlags,meanMm:final.All?.mean,p90Mm:final.All?.p90}
      await commit(reduceWizard(state,{type:'surfacePreview',nodeId:'head',report}))
    }),
    applied:applyEdit=>enqueue(async()=>{
      check()
      const next=reduceWizard(state,{type:'surfaceApplied',nodeId:'head'})
      await applyEdit()
      try{await commit(next)}
      catch{throw new CommandError('头部贴合已应用，但无法保存新建角色向导进度。请检查后再继续。')}
    })
  }
}

function base64(file){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader()
    reader.onerror=()=>reject(new CommandError('无法读取此图像。'))
    reader.onload=()=>resolve(reader.result.split(',')[1])
    reader.readAsDataURL(file)
  })
}
function waitForChange({id,revision},waitMs,signal){
  // A queued write can land between the initial read and this subscription.
  if(signal.aborted||state.id!==id||state.revision!==revision)return
  return new Promise(resolve=>{
    const timer=setTimeout(finish,Math.min(waitMs,30000))
    const unsubscribe=subscribe(finish)
    signal.addEventListener('abort',finish,{once:true})
    function finish(){
      clearTimeout(timer)
      unsubscribe()
      signal.removeEventListener('abort',finish)
      resolve()
    }
  })
}

const observed=new WeakMap()
function editorChanged(ctx,workflow){
  if(!ctx?.s||!Object.values(workflow.nodes).some(n=>n.apparel?.stamp))return false
  const previous=observed.get(ctx)
  const edit=ctx.undo?.at(-1)
  observed.set(ctx,{project:new WeakRef(ctx.s),edit:edit&&new WeakRef(edit)})
  return previous?.project.deref()!==ctx.s||previous?.edit?.deref()!==edit
}

export async function wizardCommand(name,args,signal,ctx,options={}){
  if(name==='humanoit_capture_garment_detail'||name==='humanoit_check_garment_motion')
    return apparelCapture(name,args,signal,ctx,options)
  const result=await enqueue(async()=>{
    signal.throwIfAborted()
    if(!state&&name==='humanoit_wizard_poll'){
      await restore(args.wizardId,signal)
      signal.throwIfAborted()
    }
    if(!state||state.id!==args.wizardId)throw new CommandError('请先轮询已保存的新建角色向导，或使用「打开向导」复制其当前指令。')
    const {id,revision}=state
    if(name==='humanoit_wizard_poll'){
      // Return the full snapshot after a reload even when the dialog opened
      // first. The session-only research grant can change without a revision.
      const changed=editorChanged(ctx,state)||restored||args.since!==revision
      restored=false
      return {id,revision,...(changed&&{state})}
    }
    if(name==='humanoit_wizard_image'){
      const {imageId}=args
      if(!Object.hasOwn(state.images,imageId))throw new CommandError('未知的新建角色向导图像。')
      const file=blobs.get(imageId)
      return {imageId,image:{mimeType:file.type,data:await base64(file)}}
    }
    if(name!=='humanoit_wizard_update')throw new CommandError('未知的新建角色向导操作。')
    if(revision!==args.revision)throw new CommandError('新建角色向导已变更。请轮询并检查最新反馈。')
    if(state.paused)throw new CommandError('新建角色向导已暂停。')
    try{
      let event=args.event
      if(event.type==='remove')event={...event,worn:(ctx.s?.wardrobe?.items??[]).map(i=>i.id)}
      if(event.type==='progress'&&['assembly','result'].includes(event.nodeId)&&['review','done'].includes(event.status)){
        await ensureApprovedOutfit(ctx,state.nodes)
        options.guard?.()
        signal.throwIfAborted()
      }
      if(isApparel(event.nodeId)&&(isBranchReview(event)||['apparelBrief','apparelVerdict','fitPreview'].includes(event.type))){
        if(!state.nodes[event.nodeId])throw new CommandError('未知的服装节点。请轮询当前新建角色向导。')
        event=await bindApparel(ctx,state.nodes,event)
        options.guard?.()
        signal.throwIfAborted()
      }
      const next=await (isBranchReview(event)||event.type==='fitPreview'?submitComparison(ctx,event,{guard(){},...options,signal}):
        Object.hasOwn(grants,event.type)?begin(event,signal,ctx):apply(event,signal))
      return {id,revision:next.revision}
    }catch(error){
      if(error.constructor===Error)throw new CommandError(error.message)
      throw error
    }
  })
  // Never wait in the write queue. An approval, feedback or a completed job
  // needs that same queue to persist the change that wakes this poll.
  if(name==='humanoit_wizard_poll'&&!result.state&&args.waitMs>0){
    await waitForChange(result,args.waitMs,signal)
    signal.throwIfAborted()
    if(state.id!==result.id)throw new CommandError('新建角色向导已变更。请复制当前向导指令。')
    if(editorChanged(ctx,state)||state.revision!==result.revision)return {id:state.id,revision:state.revision,state}
  }
  return result
}
