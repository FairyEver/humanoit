import {apparelDecision,checkApparelEvidence,isApparel,isPiece as piece,proofSlot,restartApparel,updateApparel} from './apparel.js'
import {checkHeadEvidence,faceViews} from './head.js'

export const previewSlots=Object.freeze([
  'body-front','body-side','body-back','dressed-front','dressed-side','dressed-back',
  'face-front','face-side','hair-front','hair-side'
])

export function previewsComplete(node){
  return previewSlots.every(slot=>Boolean(node.outputs[slot]))
}

const titles={
  ideation:'构思',previews:'预览图',body:'体形',head:'头部',hair:'发型',
  clothing:'服装',assembly:'最终贴合',result:'最终结果'
}
export const fitSources=Object.freeze({body:'body',head:'face',hair:'hair',clothing:'dressed'})
const branches=Object.keys(fitSources)
// A piece has its own decision, but uses the dressed reference pair. Only
// the four top-level branches join at Assembly.
export const captureBranchId=id=>piece(id)?'clothing':id
export const isFittingBranch=id=>branches.includes(captureBranchId(id))
export function fitReferences(nodes,id){
  if(!isFittingBranch(id)||!finished(nodes.previews))return
  const prefix=fitSources[captureBranchId(id)],{outputs}=nodes.previews
  const front=outputs[prefix+'-front'],side=outputs[prefix+'-side']
  if(front&&side)return {front,side}
}
export const isBranchReview=event=>isFittingBranch(event.nodeId)&&event.type==='progress'&&
  (event.status==='review'||event.status==='done')
const active=['ready','working','error']
const identifier=/^[a-zA-Z0-9_-]{1,80}$/
const requiresApproval=id=>['ideation','previews','result'].includes(id)
// Restored workflows may have used "done" for previews before user review
// was required. Preserve ongoing fits. New progress events cannot do this.
// Historic pieces in an already approved outfit retain their completion.
// A new "done" request for any fit goes through isBranchReview instead.
const finished=node=>node.status==='approved'||node.status==='done'&&!branches.includes(node.id)

function createNode(id,title){
  return {id,title,status:id==='ideation'?'ready':'locked',summary:'',agents:[],messages:[],outputs:{}}
}

export function createWizard(){
  const nodes=Object.fromEntries(Object.entries(titles).map(([id,title])=>[id,createNode(id,title)]))
  return {id:crypto.randomUUID(),revision:0,started:false,instructionsCopied:false,paused:false,tripo:false,allowGeneration:false,allowHair:false,nodes,images:{}}
}

function check(condition,message){
  if(!condition)throw Error(message)
}

function field(value='',limit=500){
  check(typeof value==='string'&&value.length<=limit,`文本长度不能超过 ${limit} 个字符。`)
  return value.trim()
}

function roster(agents){
  check(Array.isArray(agents)&&agents.length<=32,'最多允许 32 个代理。')
  const ids=new Set()
  return agents.map(({id,name,tokens=null,summary})=>{
    check(typeof id==='string'&&identifier.test(id)&&!ids.has(id),'代理 ID 必须唯一。')
    ids.add(id)
    check(tokens===null||Number.isSafeInteger(tokens)&&tokens>=0,'Token 数量无效。')
    return {id,name:field(name,80)||id,tokens,summary:field(summary)}
  })
}

// Apparel pieces can work concurrently with their parent. They gate its
// completion, not its start. The four top-level branches join at assembly.
function dependencies(id){
  if(id==='ideation')return []
  if(id==='previews')return ['ideation']
  if(id==='assembly')return branches
  if(id==='result')return ['assembly']
  return ['previews']
}

function unlock(nodes){
  for(const node of Object.values(nodes)){
    if(node.status==='locked'&&dependencies(node.id).every(id=>finished(nodes[id]))){
      node.status=node.heldStatus??(node.resumeStatus?'paused':'ready')
      if(node.summary==='Waiting for the revised fit.'||node.summary==='等待修改后的贴合。')node.summary='请先检查修改后的贴合结果，再继续。'
      delete node.heldStatus
    }
  }
}

// Keep existing renders and messages when suspending final fitting. A legacy
// review can restore its downstream state untouched after four approvals.
// A requested edit invalidates those decisions, never a sibling branch.
function holdFinal(nodes,changed){
  for(const node of [nodes.assembly,nodes.result]){
    if(changed){
      delete node.heldStatus
      if(node.resumeStatus)node.resumeStatus='ready'
      if(Object.keys(node.outputs).length)node.rejectedOutputs=node.outputs
      node.summary='等待修改后的贴合。'
    }else if(node.status!=='locked')node.heldStatus=node.status
    node.status='locked'
  }
}

export function restoreBranchDecisions({nodes}){
  // A legacy completion is not an artist decision. Hold existing final
  // work intact until the four decisions arrive, including any sign-off.
  let changed=false
  for(const node of Object.values(nodes)){
    if(!isFittingBranch(node.id))continue
    // Leave historic outfits that the artist already accepted intact.
    if(piece(node.id)&&nodes.clothing.status==='approved'&&node.status==='done')continue
    if(node.status==='review'&&!node.outputs['review-sheet']&&!node.legacyReview){
      node.legacyReview=true
      changed=true
      continue
    }
    if(node.status!=='done')continue
    node.status='review'
    node.legacyReview=true
    changed=true
  }
  if(changed)holdFinal(nodes,false)
  return changed
}

export function checkSubmission(state,event){
  const node=state.nodes[event.nodeId]
  check(isFittingBranch(event.nodeId)&&!state.paused&&active.includes(node?.status)&&!node.job,
    '请等待当前贴合步骤或其审核完成。')
  if(event.type!=='fitPreview'){
    requireEvidence(state.nodes,node,state.tripo)
    if(isApparel(node.id))checkApparelEvidence(state.nodes,node,event.stamp)
  }
}

function resetOutfit(outfit,revision){
  restartApparel(outfit,outfit.apparel,revision)
  if(outfit.outputs['review-sheet']||outfit.outputs['fit-preview']){
    const {'review-sheet':sheet,'fit-preview':preview,...outputs}=outfit.outputs
    outfit.outputs={...outputs,'previous-outfit':preview||sheet}
  }
}

// Invalidate only work derived from this decision. Keep feedback and the
// original brief so an agent can reconstruct the next attempt after reload.
function restart(nodes,id,revision){
  const reset=new Set([id])
  if(id==='clothing'){
    for(const key of Object.keys(nodes))if(piece(key))reset.add(key)
  }
  // Keep the coordinating agent visible while it updates an active wardrobe.
  if(piece(id)&&!active.includes(nodes.clothing.status)){
    check(nodes.clothing.status!=='paused','请先恢复服装节点，再重新开始单件服装。')
    reset.add('clothing')
  }
  if(piece(id)&&!reset.has('clothing'))resetOutfit(nodes.clothing,revision)
  // The fixed nodes are stored in topological order, followed by garments.
  for(const key of [...Object.keys(titles),...Object.keys(nodes).filter(piece)]){
    if(dependencies(key).some(parent=>reset.has(parent)))reset.add(key)
  }
  for(const key of reset){
    const {title,messages,outputs,resumeStatus,apparel}=nodes[key]
    nodes[key]={...createNode(key,title),messages}
    restartApparel(nodes[key],apparel,revision)
    // A dependency changing must never silently resume a user's paused node.
    if(resumeStatus)nodes[key].resumeStatus='ready'
    if(key==='previews'&&outputs.template)nodes[key].outputs.template=outputs.template
  }
  unlock(nodes)
}

function requireEvidence(nodes,node,tripo){
  if(node.id==='head')checkHeadEvidence(node,tripo)
  if(node.id==='ideation')check(node.outputs.master,'请先发布主图。')
  if(node.id==='previews'){
    check(!node.rejectedOutputs,'请先替换被拒绝的预览图，再请求审核。')
    const missing=previewSlots.filter(slot=>!node.outputs[slot])
    check(!missing.length,'缺少预览图：'+missing.join('、')+'。')
  }
  if(node.id==='clothing')
    check(Object.values(nodes).every(n=>!piece(n.id)||finished(n)),'请先等待用户通过每件服装。')
  if(node.id==='result'){
    check(Object.keys(node.outputs).length,'请先发布最终图像。')
    check(!node.rejectedOutputs,'请在审核前发布修改后的最终图像。')
  }
}

export function reduceWizard(state,event){
  const {type,nodeId,images=[]}=event
  check(Array.isArray(images)&&images.every(id=>typeof id==='string'&&Object.hasOwn(state.images,id)),
    '缺少一张或多张图像。')
  const revision=state.revision+1
  // Copy node records, sharing immutable message histories and image metadata.
  const nodes=Object.fromEntries(Object.entries(state.nodes).map(([id,node])=>[id,{...node}]))
  const next={...state,nodes,revision}
  function post(node,role){
    const text=field(event.text,16000)
    check(text||images.length,'请输入消息或添加图像。')
    if(type==='reject')check(text,'请说明需要修改的内容。')
    const message={id:'message-'+revision,role,text,images:[...images],time:event.time??0}
    node.messages=[...node.messages,message]
  }

  if(type==='instructionsCopied'){
    check(event.wizardId===state.id,'此新建角色向导已变更，请重新复制其指令。')
    next.instructionsCopied=true
    return next
  }
  if(['tripo','generation','researchHair'].includes(type)){
    check(typeof event.enabled==='boolean','请选择是否允许使用此服务。')
    const key={tripo:'tripo',generation:'allowGeneration',researchHair:'allowHair'}[type]
    next[key]=event.enabled
    return next
  }
  if(type==='template'){
    check(!state.paused&&nodes.previews.status!=='paused','请先恢复，再更换模板。')
    check(images.length===1,'请选择一张模板图像。')
    restart(nodes,'previews',revision)
    nodes.previews.outputs.template=images[0]
    return next
  }
  if(type==='start'){
    check(!state.started,'此新建角色向导已在运行。')
    check(images.length,'请添加一张参考图以开始。')
    post(nodes.ideation,'user')
    next.started=true
    return next
  }

  check(state.started,'请从参考图开始。')
  if((type==='pause'||type==='resume')&&nodeId===undefined){
    check(state.paused===(type==='resume'),'新建角色向导已处于此状态。')
    next.paused=type==='pause'
    return next
  }
  check(!state.paused||type==='message','请先恢复新建角色向导。')

  const node=nodes[type==='add'?'clothing':nodeId]
  check(node&&Object.hasOwn(nodes,node.id),'未知的新建角色向导节点。')
  if(type==='message'||type==='reply'){
    check(type==='message'||node.status!=='paused','请先恢复此节点。')
    post(node,type==='message'?'user':'agent')
    return next
  }
  if(type==='pause'){
    check(active.includes(node.status)||node.status==='review','此节点无法暂停。')
    node.resumeStatus=node.status
    node.status='paused'
    return next
  }
  if(type==='resume'){
    check(node.status==='paused','此节点未暂停。')
    node.status=node.resumeStatus
    delete node.resumeStatus
    return next
  }
  check(node.status!=='locked'&&node.status!=='paused','此节点已锁定或已暂停。')

  if(['apparelBrief','apparelProof','apparelVerdict'].includes(type)){
    updateApparel(nodes,node,event,revision)
    return next
  }
  if(type==='acceptDraft'){
    check(isApparel(node.id),'请选择一件服装或服装节点。')
    apparelDecision(nodes,node,event,revision)
    node.status='approved'
    unlock(nodes)
    return next
  }
  // An interim comparison and a submission are different decisions. Only
  // a new review capture can replace the sheet the artist acted on.
  if(type==='fitPreview'){
    checkSubmission(state,event)
    check(fitReferences(nodes,node.id)&&images.length===1,'请先对比已通过的正面和左侧视图。')
    if(isApparel(node.id))updateApparel(nodes,node,event,revision)
    node.outputs={...node.outputs,'fit-preview':images[0]}
    node.reportedAt=event.time??Date.now()
    return next
  }
  if(type==='compare'){
    check(node.legacyReview&&isFittingBranch(node.id)&&node.status==='review'&&images.length===1,'请选择一个待处理的旧版审核。')
    node.outputs={...node.outputs,'review-sheet':images[0]}
    delete node.legacyReview
    return next
  }
  if(type==='approve'||type==='reject'){
    if(isFittingBranch(node.id)){
      const reject=type==='reject'
      check(node.status==='review'||node.status==='done'||reject&&node.status==='approved','此贴合尚未等待审核。')
      check(event.reviewImage===node.outputs['review-sheet'],'此对比图已变更，请在决定前检查最新图像。')
      if(isApparel(node.id)){
        // Pre-gate pending reviews have no evidence record. Preserve the
        // artist's decision without inventing a verified visual verdict.
        if(!reject&&node.apparel)checkApparelEvidence(nodes,node,event.stamp)
        apparelDecision(nodes,node,event,revision)
      }
      if(reject){
        // The artist may already have explained the problem in this chat.
        if(event.text?.trim()||images.length)post(node,'user')
        node.decision='rejected'
        node.status='ready'
        node.summary='已拒绝。请阅读最新反馈并提交修改后的对比图。'
        delete node.legacyReview
        if(piece(node.id)){
          const outfit=nodes.clothing
          // A previously presented outfit includes the rejected piece.
          // Preserve the other makers' results, chat and any user pause.
          const key=outfit.status==='paused'?'resumeStatus':'status'
          if(['review','approved','done'].includes(outfit[key])){
            outfit[key]='ready'
            outfit.summary='请在修改'+node.title+'后重新检查整套穿搭。'
            outfit.agents=[]
            delete outfit.legacyReview
          }
          resetOutfit(outfit,revision)
        }
        holdFinal(nodes,true)
      }else{
        if(node.id==='clothing')requireEvidence(nodes,node,state.tripo)
        check(node.legacyReview||node.outputs['review-sheet'],'请先审核对比图。')
        node.status='approved'
        delete node.legacyReview
        unlock(nodes)
      }
      return next
    }
    check(node.status==='review','此节点未等待审核。')
    if(type==='reject'){
      post(node,'user')
      node.status='ready'
      node.summary='已请求修改'
      // Keep rejected images visible for targeted edits, but don't let the
      // same set come back for approval on a progress update or reload.
      if(node.id==='previews')node.rejectedOutputs=node.outputs
    }else{
      requireEvidence(nodes,node,state.tripo)
      node.status='approved'
      unlock(nodes)
    }
    return next
  }
  if(type==='restart'){
    restart(nodes,node.id,revision)
    return next
  }
  if(type==='add'||type==='remove'){
    check(active.includes(nodes.clothing.status)||finished(nodes.clothing),'服装当前不可编辑。')
    const id='apparel-'+revision
    if(type==='add'){
      const title=field(event.title,100)
      check(title,'请为服装命名。')
      check(Object.keys(nodes).filter(piece).length<64,'衣橱中已有 64 件服装。')
      nodes[id]=createNode(id,title)
    }else{
      check(piece(node.id),'只能移除服装节点。')
      const layers=node.apparel?.boundLayers??node.apparel?.layerIds??[]
      check(!layers.length||Array.isArray(event.worn)&&!layers.some(id=>event.worn.includes(id)),
        '请先从衣橱中移除该服装，再删除其审核历史。')
    }
    // Reopen the parent and its dependants, leaving other pieces intact.
    restart(nodes,type==='add'?id:node.id,revision)
    if(type==='remove')delete nodes[node.id]
    return next
  }

  if(isBranchReview(event)){
    checkSubmission(state,event)
    check(images.length===1&&images[0]!==node.outputs['review-sheet'],'请在审核前采集新的参考图与结果对比图。')
    node.outputs={...node.outputs,'review-sheet':images[0]}
    if(node.apparel)node.apparel={...node.apparel,preview:images[0]}
    delete node.outputs['fit-preview']
    if(node.decision==='rejected'&&!event.summary)node.summary='修改后的贴合已可供审核。'
    delete node.decision
    delete node.legacyReview
  }
  const previewReview=node.id==='previews'&&node.status==='review'&&type==='progress'&&event.status==='review'
  if(type==='progress'&&event.status==='done')check(!requiresApproval(node.id),'需要用户通过。')
  check(active.includes(node.status)||previewReview,'请先重新开始此节点，再修改其成果。')
  switch(type){
    case 'progress':{
      const status=isBranchReview(event)?'review':event.status??'working'
      check(['working','review','done','error'].includes(status),'进度状态无效。')
      if(!isBranchReview(event)&&(status==='review'||status==='done'))requireEvidence(nodes,node,state.tripo)
      node.agents=roster(event.agents??[])
      if(event.summary!==undefined)node.summary=field(event.summary)
      // An explicit empty roster hands this step back while it waits.
      // Older coordinators can still report a working step without a roster.
      if(status==='working'&&event.agents?.length===0)node.waiting=true
      else delete node.waiting
      node.reportedAt=event.time??Date.now()
      node.status=status
      unlock(nodes)
      break
    }
    case 'output':{
      const slot=event.slot
      check(typeof slot==='string'&&identifier.test(slot)&&!proofSlot(slot)&&!['template','review-sheet','fit-preview','__proto__','constructor','prototype'].includes(slot),
        '输出槽位无效。')
      check(!isFittingBranch(node.id)||slot!=='comparison',
        '若要发布匹配的正面和左侧对比图，请使用 humanoit_wizard_publish，slot 设为 "fit-preview"，capture 设为 {}。头部三联图请发布为 "triptych"。')
      if(node.id==='previews')check(previewSlots.includes(slot),'请选择十个预览槽位之一。')
      check(images.length===1,'请选择一张输出图像。')
      node.outputs={...node.outputs,[slot]:images[0]}
      node.status='working'
      node.reportedAt=event.time??Date.now()
      if(node.rejectedOutputs&&!Object.values(node.rejectedOutputs).includes(images[0]))delete node.rejectedOutputs
      if(node.id==='previews'){
        // A paired provider job may still be replacing its second view.
        // Its controller requests review when the whole batch is committed.
        if(!node.job&&!node.rejectedOutputs&&previewsComplete(node)){
          node.status='review'
          node.summary='请在贴合前审核这十个视角。'
        }
      }
      break
    }
    case 'surfacePreview':
      // These internal results come from the editor's measured solve. The
      // public wizard event schema does not accept them from an assistant.
      check(node.id==='head'&&node.scanFile,'请在贴合前选择头部扫描模型。')
      node.surface={...event.report,decision:'preview'}
      node.status='working'
      node.summary='3D 贴合已测量。请审核表面与动作检查结果。'
      break
    case 'surfaceApplied':
    case 'retainHead':{
      check(node.id==='head'&&node.surface?.decision==='preview','请在决定前测量当前头部扫描模型。')
      const retained=type==='retainHead'
      const reason=retained?field(event.reason):''
      if(retained)check(reason,'请说明为什么现有头部更合适。')
      else check(!node.surface.safetyFlags?.length&&!node.surface.motionFlags,'此候选未通过表面或动作检查。')
      node.surface={...node.surface,decision:retained?'retained':'applied',...(retained&&{reason})}
      node.status='working'
      node.summary=retained?reason:'3D 贴合已应用。请检查眼睛、嘴唇、皮肤和颈部衔接。'
      if(!retained){
        node.outputs={...node.outputs}
        for(const slot of faceViews)delete node.outputs[slot]
        delete node.outputs.comparison
        delete node.outputs['fit-preview']
        delete node.portraitStages
      }
      break
    }
    case 'scanned':
      check(state.tripo&&['body','head'].includes(node.id),'此节点上 Tripo 已禁用或不可用。')
      check(typeof event.scanId==='string'&&/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(event.scanId),'扫描 ID 无效。')
      check(event.scanFile===`wizard-${node.id}-${event.scanId}.glb`,'扫描文件名无效。')
      delete node.surface
      node.scanId=event.scanId
      node.scanFile=event.scanFile
      node.status='working'
      break
    default: throw Error('未知的新建角色向导事件。')
  }
  return next
}
