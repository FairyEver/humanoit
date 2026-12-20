import React from 'react'
import {ChevronRight} from 'lucide-react'
import {apparelNextStep,canAcceptDraft,draftExceptions,openDefects} from './apparel.js'

const captions={light:'材质光照测试','motion-front':'动作 · 正面','motion-left':'动作 · 左侧'}
const decisions={draft:'按当前效果接受',approved:'已通过',rejected:'已请求修改'}
const verdictLabels={PASS:'通过',REWORK:'需返工',UNVERIFIED:'未验证'}
const verdictLabel=verdict=>verdictLabels[verdict]||verdict
const roleLabels={critic:'独立评审',maker:'制作方',lead:'负责人'}

function Issues({items}){
  return items?.length?<ul className="hw-apparel-issues">
    {items.map((text,i)=><li key={i}>{text}</li>)}
  </ul>:null
}

export function DraftExceptions({apparel}){
  return <details className="hw-assets hw-apparel-exceptions">
    <summary><ChevronRight size={14}/><strong>包含一个按当前效果接受的服装草稿</strong></summary>
    <Issues items={apparel.exceptions}/>
  </details>
}

export function DraftDecision({state,node,busy,decide}){
  if(state.paused||node.status==='paused')return null
  if(!canAcceptDraft(state.nodes,node))return <p className="hw-draft-footer">
    {node.apparel?.verdict==='PASS'?'视觉审核已完成。请等待提交的对比结果来通过此贴合。':
      apparelNextStep(state.nodes,node)?.action||'继续前请审核最新对比图。'}
  </p>
  return <div className="hw-draft-footer">
    <div>
      <strong>草稿 · 视觉审核 {verdictLabel(node.apparel?.verdict||'UNVERIFIED')}</strong>
      <p>继续使用此版本，并保留以下例外记录。</p>
      <Issues items={draftExceptions(state.nodes,node)}/>
    </div>
    <button className="hw-card-btn" type="button" disabled={busy} onClick={()=>decide('acceptDraft')}>
      按当前效果接受
    </button>
  </div>
}

function Evidence({apparel,thumbnail}){
  if(!apparel.proofs?.length)return null
  const items=apparel.proofs.map(({imageId,kind,feature,stale,meta})=>{
    const label=kind==='detail'?feature+(feature===apparel.weakest?' · 最弱视角':''):captions[kind]||kind
    const layer=apparel.layerIds?.length>1&&meta?.layerId
    return {id:imageId,label:(stale?'上一版 · ':'')+label+(layer?' · 第 '+layer+' 层':'')}
  })
  return <div className="hw-outputs hw-apparel-evidence" role="group" aria-label="服装证据">
    {items.map(({id,label},index)=><figure key={id}>
      {thumbnail(id,label,{items,initial:index})}
      <figcaption title={label}>{label}</figcaption>
    </figure>)}
  </div>
}

function ReviewHistory({apparel}){
  const {reviews=[],decisions:history=[]}=apparel
  const entries=[...reviews,...history].sort((a,b)=>b.revision-a.revision)
  if(!entries.length)return null
  return <details className="hw-assets">
    <summary><ChevronRight size={14}/>审核历史 <span>{entries.length}</span></summary>
    {entries.map(entry=><div key={entry.revision} className="hw-apparel-entry">
      <strong>{entry.decision?'你 · '+decisions[entry.decision]:
        entry.reviewer+' · '+(roleLabels[entry.role]||entry.role)+' · '+verdictLabel(entry.verdict)}</strong> · 修订 {entry.revision}
      {entry.notes&&<p>{entry.notes}</p>}
      {entry.correction&&<p>{entry.correction}</p>}
      {entry.closes?.length>0&&<p>已关闭修订 {entry.closes.join('、')}</p>}
      <Issues items={entry.exceptions}/>
    </div>)}
  </details>
}

export function ApparelReview({nodes,node,thumbnail,children}){
  const {apparel={}}=node
  const step=apparelNextStep(nodes,node)
  const verdict=apparel.verdict||'UNVERIFIED'
  const defects=openDefects(node)
  const count=apparel.features?.length?apparel.features.length+1+(apparel.motion?2:0):0
  const captured=apparel.proofs?.filter(p=>!p.stale).length||0
  return <section className="hw-apparel" aria-label="服装审核">
    <div className="hw-caption">
      <strong data-verdict={verdict}>视觉审核 · {verdictLabel(verdict)}</strong>
      {apparel.layerIds?.length>1?<span title={step?.action}>
        {captured} 张采集 · {apparel.layerIds.length} 层
      </span>:count>0?<span title={step?.action}>已采集 {captured} / {count} 项检查</span>:
        step&&<span title={step.action}>等待证据</span>}
    </div>
    {defects.length>0&&<>
      <strong>未解决缺陷</strong>
      <Issues items={defects.map(d=>d.notes)}/>
    </>}
    {children}
    {apparel.draft&&<details className="hw-assets">
      <summary><ChevronRight size={14}/>已接受的例外 <span>{apparel.exceptions.length}</span></summary>
      <Issues items={apparel.exceptions}/>
    </details>}
    <Evidence apparel={apparel} thumbnail={thumbnail}/>
    <ReviewHistory apparel={apparel}/>
  </section>
}
