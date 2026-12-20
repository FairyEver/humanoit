// Only the editor binds a capture to the active layers and their inputs.
// Reviewers supply judgments. An artist can keep an unfinished draft without
// changing those judgments. Keep previous decisions even across restarts.
export const isPiece=id=>/^apparel-\d+$/.test(id)
export const isApparel=id=>id==='clothing'||isPiece(id)
export const proofSlot=slot=>slot.startsWith('apparel-proof-')
export const openDefects=node=>(node.apparel?.defects??[]).filter(d=>!d.closedAt)
const roles=['critic','maker','lead']
const active=node=>['ready','working','error'].includes(node.status)
const pieces=nodes=>Object.values(nodes).filter(node=>isPiece(node.id))
const sameIds=(a,b)=>a.length===b.length&&a.every(id=>b.includes(id))
const identity=value=>value.trim().normalize('NFKC').toLowerCase()
const validText=(value,max)=>typeof value==='string'&&value.trim()&&value.length<=max

function history({defects=[],reviews=[],decisions=[],layerIds=[],boundLayers=layerIds}={},since){
  return {defects,reviews,decisions,boundLayers,since,proofs:[],
    verdict:defects.some(d=>!d.closedAt&&d.verdict==='REWORK')?'REWORK':'UNVERIFIED'}
}

function clearProofs(node){
  node.outputs=Object.fromEntries(Object.entries(node.outputs).filter(([slot])=>!proofSlot(slot)))
}

export function restartApparel(node,previous,revision){
  if(!previous)return
  clearProofs(node)
  node.apparel=history(previous,revision)
}

function missingProofs(node){
  const a=node.apparel
  const missing=[]
  if(a?.legacyClothing)missing.push('旧版服装仍可见。请将其替换为可审核的衣橱图层、将其隐藏，或接受此预览图为草稿。')
  if(!a?.maker)missing.push('缺少包含可见图层、制作方和标志性特征的服装说明。')
  if(!a?.preview||![node.outputs['fit-preview'],node.outputs['review-sheet']].includes(a.preview))
    missing.push('缺少最新的匹配贴合预览图。')
  if(!a?.layerIds?.length)return missing
  const current=a.proofs.filter(p=>!p.stale&&node.outputs[p.slot]===p.imageId)
  const has=(kind,feature)=>current.some(p=>p.kind===kind&&(!feature||p.feature===feature))
  for(const feature of a.features??[]){
    if(!has('detail',feature))missing.push('缺少特征 '+feature+' 的匹配细节图。')
  }
  if(isPiece(node.id)&&a.layerIds.length>1){
    const covered=new Set(current.filter(p=>p.kind==='detail').map(p=>p.meta?.layerId))
    for(const id of a.layerIds){
      if(!covered.has(id))missing.push('缺少图层 '+id+' 的匹配细节图。')
    }
  }
  if(!has('light'))missing.push('缺少材质光照扫描。')
  if(a.motion)for(const angle of ['front','left']){
    if(!has('motion-'+angle))missing.push('缺少'+(angle==='front'?'正面':'左侧')+'的当前服装动态证据。')
  }
  return missing
}

function missingReviews(node){
  const a=node.apparel
  if(!a?.maker||!a.layerIds.length&&!openDefects(node).length)return []
  return roles.filter(role=>!a.reviews.some(r=>r.revision>=a.since&&r.role===role&&r.verdict==='PASS'))
}

function dependencies(nodes,node){
  if(node.id!=='clothing')return []
  const errors=[]
  const children=pieces(nodes)
  const covered=children.flatMap(n=>n.apparel?.layerIds??[])
  if(children.some(n=>!['approved','done'].includes(n.status)))errors.push('请先等待用户通过每件服装。')
  for(const n of children){
    if(n.apparel?.draft)errors.push(n.title+' 已按草稿确认。'+n.apparel.exceptions.join(' '))
    else if(['approved','done'].includes(n.status)&&n.apparel?.verdict!=='PASS')errors.push(n.title+' 尚无已核实的审核。')
  }
  const layers=node.apparel?.layerIds
  if(layers&&!sameIds(layers,covered))errors.push('请将每个可见造型图层与其各自的已通过服装说明对应。')
  return errors
}

function needsChange(node){
  return openDefects(node).some(d=>d.verdict==='REWORK'&&d.stamp===node.apparel.stamp)
}

function missing(node){
  const errors=missingProofs(node)
  if(needsChange(node))
    errors.unshift('请先修正可见缺陷，再重新审核此版本。')
  for(const role of missingReviews(node)){
    errors.push('缺少'+(role==='critic'?'独立评审':role==='maker'?'制作方':'负责人')+'的通过记录。')
  }
  return errors
}

export function draftExceptions(nodes,node){
  const defects=openDefects(node).map(d=>d.verdict+' #'+d.revision+' '+d.notes)
  return [...defects,...dependencies(nodes,node),...missing(node)]
}

export function canAcceptDraft(nodes,node){
  return isApparel(node.id)&&active(node)&&!!node.apparel?.stamp&&!!node.outputs['fit-preview']&&
    (node.id!=='clothing'||pieces(nodes).every(n=>['approved','done'].includes(n.status)))&&draftExceptions(nodes,node).length>0
}

export function apparelNextStep(nodes,node,stamp=node.apparel?.stamp){
  if(!isApparel(node.id)||['paused','locked'].includes(node.status))return
  if(node.apparel?.stamp&&node.apparel.stamp!==stamp)
    return {label:'服装已变更',action:'请检查可见图层，并为当前版本重新提交 apparelBrief 和证据。'}
  if(!active(node))return
  const label=node.apparel?.verdict??'UNVERIFIED'
  const blocked=dependencies(nodes,node)[0]
  if(blocked)return {label,action:blocked}
  if(!node.apparel?.maker&&!node.apparel?.legacyClothing)return {label,action:'请通过 apparelBrief 提交可见图层、制作方、标志性特征以及最薄弱特征。'}
  const action=missing(node)[0]
  if(!action)return {label:'可提交审核',action:'在同一件服装保持可见时，使用 progress、status review 和 agents:[] 请求审核。'}
  if(missingProofs(node).length||needsChange(node))return {label,action}
  const role=missingReviews(node)[0],defects=openDefects(node)
  const close=role==='lead'&&defects.length?' 请复核，并包含修正说明以及以下缺陷版本的 closes：'+defects.map(d=>d.revision).join(', ')+'.':''
  return {label,action:action+' 请通过 apparelVerdict 记录'+(role==='critic'?'独立评审':role==='maker'?'制作方':'负责人')+'的结论。'+close}
}

function current(node,stamp){
  if(!stamp||stamp!==node.apparel?.stamp)throw Error('服装已变更。请重新提交 apparelBrief 并采集新的证明。')
}

export function checkApparelEvidence(nodes,node,stamp){
  const error=draftExceptions(nodes,node)[0]
  if(error)throw Error(error)
  current(node,stamp)
  if(node.apparel.layerIds.length&&node.apparel.verdict!=='PASS')throw Error('请先完成视觉审核。')
}

function brief(node,event,revision){
  const {maker,features,weakest,layerIds,motion,stamp,dependencyStamp,legacyClothing}=event
  if(!validText(maker,80)||!Array.isArray(layerIds)||layerIds.length>64||
    !layerIds.every(id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(id))||
    new Set(layerIds).size!==layerIds.length||isPiece(node.id)&&!layerIds.length)
    throw Error('请填写此服装的制作方以及唯一可见图层。')
  if(!Array.isArray(features)||features.length>32||!features.every(f=>validText(f,80))||
    new Set(features.map(identity)).size!==features.length||
    (layerIds.length?!features.includes(weakest):features.length||weakest))
    throw Error('请列出不同的标志性特征，并指出最薄弱的一项。')
  if(typeof motion!=='boolean')throw Error('请确认这套服装是否需要动态证明。')
  const a=history(node.apparel,revision)
  // Preserve the layer identities even when a restart or a different
  // brief clears the captures. They protect the artist's decisions.
  if(isPiece(node.id))a.boundLayers=[...new Set([...a.boundLayers,...layerIds])]
  node.apparel={...a,maker:maker.trim(),layerIds:[...layerIds],features:[...features],weakest,motion,stamp,dependencyStamp,legacyClothing}
  clearProofs(node)
  delete node.outputs['fit-preview']
}

function preview(node,event,revision){
  const {layerIds,motion,stamp,images,dependencyStamp}=event
  const a=node.apparel
  if(isPiece(node.id)&&!a?.maker)throw Error('请先调用 apparelBrief 确定服装，再生成预览。')
  const changed=a?.stamp!==stamp
  if(changed&&(!Array.isArray(layerIds)||typeof motion!=='boolean'))throw Error('请在生成预览前检查可见图层和动态需求。')
  if(changed&&isPiece(node.id)&&!sameIds(layerIds,a.layerIds))throw Error('服装已变更。请先重新提交 apparelBrief。')
  if(changed)clearProofs(node)
  const keep=!changed||a?.maker&&sameIds(layerIds,a.layerIds)
  const legacyClothing=event.legacyClothing??(!changed&&a.legacyClothing)
  node.apparel={...(keep?a:{}),...history(a,revision),stamp,legacyClothing,preview:images[0],
    ...(changed?{layerIds:[...layerIds],motion,dependencyStamp}:{proofs:a.proofs})}
}

function proof(node,event,revision){
  const {kind,feature,images}=event
  const a=node.apparel
  if(!a?.maker||!a.layerIds.length)throw Error('请先调用 apparelBrief 声明服装。')
  if(images?.length!==1||!['detail','light','motion-front','motion-left'].includes(kind)||
    (kind==='detail'||feature!==undefined)&&!a.features.includes(feature))
    throw Error('请为已声明的特征采集所需的服装证明。')
  const layer=a.layerIds.indexOf(event.meta?.layerId)
  const grouped=isPiece(node.id)&&a.layerIds.length>1
  if(kind==='detail'&&layer<0&&(grouped||event.meta?.layerId!==undefined))
    throw Error('请采集服装说明中某个图层的匹配细节。')
  const suffix=grouped?'-'+layer:''
  const slot='apparel-proof-'+(kind==='detail'?'detail-'+a.features.indexOf(feature)+suffix:kind)
  const proofs=[...a.proofs.filter(p=>p.slot!==slot),{slot,kind,feature,imageId:images[0],meta:event.meta}]
  node.outputs={...node.outputs,[slot]:images[0]}
  node.apparel={...a,...history(a,revision),proofs}
}

function defect(node,revision,verdict,notes){
  const a=node.apparel
  const defects=[...a.defects,{revision,verdict,notes,stamp:a.stamp}]
  // Keep the last comparison available as a draft, never as fresh evidence.
  const proofs=a.proofs.map(p=>({...p,stale:true}))
  node.apparel={...a,...history({...a,defects},revision+1),proofs,preview:undefined}
}

function review(node,event,revision){
  const a=node.apparel
  const {role,reviewer,notes,verdict,correction,closes}=event
  if(!a?.maker||!a.layerIds.length&&!openDefects(node).length)throw Error('请先调用 apparelBrief 声明服装。')
  if(!roles.includes(role)||!validText(reviewer,80)||!validText(notes,2000)||!['PASS','REWORK','UNVERIFIED'].includes(verdict))
    throw Error('请填写审核人、结论和审核发现。')
  const who=identity(reviewer)
  if((role==='maker')!==(who===identity(a.maker))||
    a.reviews.some(r=>r.revision>=a.since&&r.role!==role&&identity(r.reviewer)===who))
    throw Error('制作方、独立评审和负责人必须由不同的人担任。')
  const pending=openDefects(node)
  const closing=verdict==='PASS'&&role==='lead'&&pending.length
  if(closing){
    if(!validText(correction,2000)||!Array.isArray(closes)||!sameIds(pending.map(d=>d.revision),closes))
      throw Error('请逐一复核每个缺陷，并填写修正说明以及所有未解决缺陷版本的 closes。')
  }else if(closes!==undefined||correction!==undefined)throw Error('只有负责人的最终 PASS 才能关闭未解决的缺陷。')
  if(verdict==='PASS'){
    const error=missingProofs(node)[0]
    if(error)throw Error(error)
    if(needsChange(node))throw Error('请先修正可见缺陷，再重新审核此版本。')
    const next=missingReviews(node)[0]
    if(next!==role)throw Error(next?'请先记录'+(next==='critic'?'独立评审':next==='maker'?'制作方':'负责人')+'的审核。':'此版本已通过。')
  }
  const reviews=[...a.reviews,{revision,role,reviewer:reviewer.trim(),notes:notes.trim(),verdict,correction,closes}]
  node.apparel={...a,reviews}
  if(verdict!=='PASS')defect(node,revision,verdict,notes)
  else if(role==='lead'){
    node.apparel.verdict='PASS'
    node.apparel.defects=a.defects.map(d=>d.closedAt?d:{...d,closedAt:revision})
  }
}

export function updateApparel(nodes,node,event,revision){
  if(!isApparel(node.id)||!active(node)||node.job)throw Error('请选择进行中的服装或 Clothing。')
  if(typeof event.stamp!=='string'||!event.stamp)throw Error('请在编辑器中检查当前服装。')
  if(event.type==='apparelBrief')brief(node,event,revision)
  else if(event.type==='fitPreview')preview(node,event,revision)
  else{
    current(node,event.stamp)
    if(event.type==='apparelProof')proof(node,event,revision)
    else{
      const blocked=dependencies(nodes,node)[0]
      if(event.verdict==='PASS'&&blocked)throw Error(blocked)
      review(node,event,revision)
    }
  }
  node.reportedAt=event.time??Date.now()
}

export function apparelDecision(nodes,node,event,revision){
  const a=node.apparel??history(undefined,revision)
  const draft=event.type==='acceptDraft'
  const reject=event.type==='reject'
  const decision=reject?'rejected':draft?'draft':'approved'
  const exceptions=draft?draftExceptions(nodes,node):undefined
  if(draft){
    if(!canAcceptDraft(nodes,node)||event.reviewImage!==node.outputs['fit-preview'])
      throw Error('接受此草稿前，请检查最新的贴合预览图和每件服装的通过状态。')
    current(node,event.stamp)
    node.outputs={...node.outputs,'review-sheet':event.reviewImage}
    delete node.outputs['fit-preview']
    node.summary='已按当前效果确认。'+exceptions.join(' ').slice(0,470)
    delete node.decision
    node.agents=[]
  }
  node.apparel={...a,draft,exceptions,decisions:[...a.decisions,{revision,decision,exceptions}]}
  if(reject)defect(node,revision,'REWORK',event.text?.trim()||node.messages.findLast(m=>m.role==='user')?.text||'创作者要求修改。')
}
