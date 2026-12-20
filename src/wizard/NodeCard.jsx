import React,{useEffect,useLayoutEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {
  ArrowDown, Blend, Brush, Check, ChevronLeft, ChevronRight, CircleAlert, CircleCheck, CircleX, Download, Eye,
  Clock, Copy, Images, Layers, LoaderCircle, LockKeyhole, Pause, PersonStanding, Play, RotateCcw,
  ScanFace, Shirt, Upload, UserRoundCheck, X, ZoomIn
} from 'lucide-react'
import {Composer,imageError} from './Composer.jsx'
import {ApparelReview,DraftDecision,DraftExceptions} from './ApparelReview.jsx'
import {isApparel,proofSlot} from './apparel.js'
import {headStep} from './head.js'
import {isFittingBranch} from './model.js'
import {overviewContent} from './overview.js'
import {nodePhase,phases} from './status.js'
import './cards.css'

const stages={
  ideation:[Blend,'全身肖像将显示在这里。'],
  previews:[Images,'通过肖像后即可生成十张匹配视角。'],
  body:[PersonStanding,'在正面、左侧和背面视图中匹配比例。'],
  head:[ScanFace,'对照两张光头视图贴合面部特征。'],
  hair:[Brush,'根据已贴合头部匹配轮廓、质感和发际线。'],
  clothing:[Shirt,'每件服装都有各自的贴合流程和对话。'],
  assembly:[Layers,'对照正面和侧面视图检查穿着后的角色。'],
  result:[UserRoundCheck,'审核组装完成的角色并通过最终贴合。']
}
const badges={
  locked:LockKeyhole,ready:Play,handoff:Copy,copied:Check,waiting:Clock,queued:Clock,inactive:Clock,
  working:LoaderCircle,review:Eye,rejected:CircleX,approved:CircleCheck,acceptedDraft:Eye,done:CircleCheck,paused:Pause,error:CircleAlert
}
const sets=[['body','体形'],['dressed','着装'],['face','光头'],['hair','含发型']]
const angles=['正面','左侧','背面']
// Keep the bald and dressed sets aligned by angle, including both portraits.
const reviewViews=[
  ['body-front','体形 正面'],['body-side','体形 左侧'],['body-back','体形 背面'],
  ['face-front','面部 正面'],['face-side','面部 左侧'],
  ['dressed-front','服装 正面'],['dressed-side','服装 左侧'],['dressed-back','服装 背面'],
  ['hair-front','发型 正面'],['hair-side','发型 左侧']
]
const tokenCount=new Intl.NumberFormat()
const clock=new Intl.DateTimeFormat(undefined,{hour:'numeric',minute:'2-digit'})

function IconButton({label,icon:Icon,...props}){
  return <button type="button" className="hw-card-icon" title={label} aria-label={label} {...props}><Icon size={15}/></button>
}

function FitDecision({title,busy,decide}){
  return <div className="hw-card-decision hw-review-actions">
    <button type="button" className="hw-card-btn" disabled={busy} onClick={()=>decide('reject')}>拒绝</button>
    <button type="button" className="hw-card-btn hw-card-approve" disabled={busy} onClick={()=>decide('approve')}>
      <Check size={14}/>通过 {title}
    </button>
  </div>
}

function Viewer({items,initial,imageUrl,close,reviewImage,children}){
  const dialog=useRef(null)
  const [index,setIndex]=useState(initial)
  const [zoom,setZoom]=useState(1)
  const [loaded,setLoaded]=useState(null)
  const {id,label}=items[index]
  const url=imageUrl(id)
  function cycle(delta){
    setIndex(i=>(i+delta+items.length)%items.length)
    setZoom(1)
  }
  useEffect(()=>{
    const el=dialog.current
    el.showModal()
    return ()=>el.close()
  },[])
  return createPortal(
    <dialog ref={dialog} className="hw-viewer" aria-label="查看图像" onCancel={close}
      onKeyDown={event=>{
        event.stopPropagation()
        if(event.target.tagName==='INPUT')return
        if(event.key==='ArrowRight')cycle(1)
        if(event.key==='ArrowLeft')cycle(-1)
      }}>
      <div className="hw-viewer-bar">
        {items.length>1&&<>
          <IconButton label="上一张图像" icon={ChevronLeft} onClick={()=>cycle(-1)}/>
          <span>{index+1} / {items.length}</span>
          <IconButton label="下一张图像" icon={ChevronRight} onClick={()=>cycle(1)}/>
        </>}
        <strong title={label}>{label}</strong>
        <ZoomIn size={14}/>
        <input type="range" aria-label="图像放大倍数" min="1" max="5" step=".25" value={zoom}
          onChange={e=>setZoom(Number(e.target.value))}/>
        <IconButton label="关闭预览" icon={X} onClick={close}/>
      </div>
      <div className="hw-viewer-scroll" key={id}>
        {url?<img src={url} alt={label} onLoad={()=>setLoaded(id)}
          style={{width:zoom*100+'%',height:zoom*100+'%'}}/>:'预览不可用'}
      </div>
      {url&&id===loaded&&id===reviewImage&&children}
    </dialog>,document.querySelector('.hw-root'))
}

function Template({id,disabled,act,notify,thumbnail,hasWork}){
  const input=useRef(null)
  const [over,setOver]=useState(false)
  function choose(files){
    if(disabled||!files.length)return
    if(files.length!==1)return notify('请选择一张模板图像。')
    const error=imageError(files[0])
    if(error)return notify(error)
    if(hasWork&&!window.confirm('替换模板并清除现有预览图及依赖的贴合结果？聊天记录会保留。'))return
    act({type:'template',files:[files[0]]}).catch(()=>{})
  }
  return <div className={'hw-template'+(over?' hw-over':'')+(hasWork&&id?' hw-compact':'')}
    onDragOver={e=>{e.stopPropagation();e.preventDefault();if(!disabled)setOver(true)}}
    onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget))setOver(false)}}
    onDrop={e=>{e.stopPropagation();e.preventDefault();setOver(false);choose(e.dataTransfer.files)}}>
    {id&&thumbnail(id,'贴合模板')}
    <input hidden type="file" ref={input} accept="image/png,image/jpeg,image/webp" onChange={e=>{
      choose(e.target.files)
      e.target.value=''
    }}/>
    <button type="button" disabled={disabled} onClick={()=>input.current.click()}>
      {!id&&<Upload size={18}/>}
      <span><strong>贴合模板</strong>
        {id?(hasWork?'':'拖入图像或点击替换'):'拖入穿着合身衣物的光头 T 姿势图'}</span>
      {id?'替换':'浏览'}
    </button>
  </div>
}

function PreviewSet({outputs,thumbnail,started}){
  const count=Object.keys(outputs).filter(slot=>slot!=='template').length
  return <div className={started?'hw-views hw-compact':'hw-views'}>
    {!started&&<div className="hw-caption"><span>参考视图</span><span>{count} / 10</span></div>}
    <div className="hw-views-grid">
      <span>{started&&count+' / 10'}</span>{angles.map(angle=><span key={angle}>{angle}</span>)}
      {sets.map(([prefix,name],i)=><React.Fragment key={prefix}>
        <strong>{name}</strong>
        {['front','side','back'].map((side,index)=>{
          const key=prefix+'-'+side
          if(i>1&&index===2)return <span key={key}>—</span>
          return <div className="hw-view" key={key}>
            {outputs[key]?thumbnail(outputs[key],name+' · '+angles[index]):<Images size={14}/>}
          </div>
        })}
      </React.Fragment>)}
    </div>
  </div>
}

function Guide({copied}){
  return <div className="hw-guide">
    <h3>使用方式</h3>
    <ol>
      <li><strong>放入参考图</strong>
        输入或口述每张照片中要保留的内容，然后点击“开始”。</li>
      <li><strong>{copied?'指令已复制':'复制 LLM 指令'}</strong>
        {copied?'将指令粘贴到受信任助手的对话中。':
          '点击上方按钮，然后将指令粘贴到助手的对话中。'}</li>
      <li><strong>看你的 LLM 构建角色</strong>
        审核肖像，按步骤推进，并在此提出修改。</li>
    </ol>
  </div>
}

function Activity({node,phase}){
  const count=phase==='working'?node.agents.length:0
  const label=phase==='inactive'&&node.reportedAt?'上次报告 '+clock.format(node.reportedAt):
    phase==='queued'?'下一步':phase==='working'?'进度':'上次报告'
  return <details className="hw-activity">
    <summary>
      <ChevronRight size={14}/>
      <strong>{count?count+' 个代理':label}</strong>
      {node.summary&&<span title={node.summary}>{node.summary}</span>}
    </summary>
    {node.summary&&<p>{node.summary}</p>}
    {node.agents.map(agent=><div key={agent.id} className="hw-agent">
      <strong>{agent.name}</strong>
      <span>{agent.tokens==null?'Token 不可用':tokenCount.format(agent.tokens)+' 个 Token'}</span>
      {agent.summary&&<div>{agent.summary}</div>}
    </div>)}
  </details>
}

function Conversation({node,thumbnail,state}){
  const list=useRef(null)
  const following=useRef(true)
  const [away,setAway]=useState(false)
  const latest=node.messages.at(-1)
  function bottom(){
    const el=list.current
    el.scrollTop=el.scrollHeight
    following.current=true
    setAway(false)
  }
  useLayoutEffect(()=>{
    if(following.current||latest?.role==='user')bottom()
  },[latest?.id])
  useLayoutEffect(()=>{
    const el=list.current
    // Opening the roster, adding images or growing the composer changes
    // the space for the log even if no new message has arrived.
    const observer=new ResizeObserver(()=>{if(following.current)bottom()})
    observer.observe(el)
    observer.observe(el.firstElementChild)
    return ()=>observer.disconnect()
  },[])
  return <div className="hw-thread">
    <div className="hw-messages" ref={list} role="log" aria-label={node.title+' 对话'}
      onScroll={({currentTarget:el})=>{
        following.current=el.scrollHeight-el.scrollTop-el.clientHeight<12
        setAway(!following.current)
      }}>
      <div className="hw-history">
        {!latest&&<span className="hw-empty-thread">在此发送反馈或附加截图。</span>}
        {node.messages.map(message=><div key={message.id} className="hw-message" data-role={message.role}>
          <div><strong>{message.role==='user'?'你':message.role==='agent'?'代理':'系统'}</strong>
            <time>{clock.format(message.time)}</time></div>
          {message.text&&<p>{message.text}</p>}
          {!!message.images.length&&<div className="hw-message-images">
            {message.images.map((id,i)=><React.Fragment key={i}>
              {thumbnail(id,state.images[id]?.name||'附件 '+(i+1))}
            </React.Fragment>)}
          </div>}
        </div>)}
      </div>
    </div>
    {away&&<button className="hw-card-btn hw-latest" type="button" onClick={bottom}><ArrowDown size={13}/>最新</button>}
  </div>
}

function ReviewSheet({outputs,thumbnail}){
  const items=reviewViews.map(([slot,label])=>({id:outputs[slot],label}))
  return <div className="hw-review-sheet" role="group" aria-label="审核十张参考视图">
    {items.map(({id,label},index)=><figure key={label}>
      {thumbnail(id,label,{items,initial:index})}
      <figcaption>{label}</figcaption>
    </figure>)}
  </div>
}

function Comparison({url,reviewing,portrait,previous,preview,draft,accepted,open}){
  const [side,showSide]=useState(false)
  if(reviewing)return <div className="hw-review-comparison">
    <button type="button" className="hw-compare-frame" aria-label="查看参考图与结果对比" disabled={!url} onClick={open}>
      {url&&<img src={url} draggable={false} alt="" style={{objectPosition:portrait&&side?'bottom':'top'}}/>}
    </button>
    <div className="hw-compare-tools">
      {portrait?<div role="group" aria-label="对比角度">
        <button aria-pressed={!side} onClick={()=>showSide(false)}>正面</button>
        <button aria-pressed={side} onClick={()=>showSide(true)}>左侧面</button>
      </div>:<strong>参考图与结果对比</strong>}
      <button type="button" onClick={open} disabled={!url}><ZoomIn size={14}/>查看两个角度</button>
    </div>
  </div>
  return <button type="button" className="hw-comparison"
    aria-label={draft?'预览草稿':'查看参考图与结果对比'} disabled={!url} onClick={open}>
    {url?<img src={url} alt="" draggable={false}/>:<Images size={16}/>}
    <strong>{draft?'预览草稿':accepted?'草稿已确认':preview?'贴合预览 · 双角度':previous?'上次对比':'参考图与结果对比'}</strong>
    <span><ZoomIn size={14}/>放大</span>
  </button>
}

function Assets({node,thumbnail,children}){
  const slots=Object.entries(node.outputs).filter(([key])=>key!=='template')
  return <>
    <details className="hw-assets">
      <summary><ChevronRight size={14}/><Images size={14}/>模板与视图 <span>{slots.length} / 10</span></summary>
      {children}
    </details>
    {slots.length>0&&<div className="hw-asset-strip">
      {slots.map(([slot,image])=><React.Fragment key={slot}>{thumbnail(image,slot.replaceAll('-',' '))}</React.Fragment>)}
    </div>}
  </>
}

function OverviewList({state,rows,imageUrl}){
  return <div className="hw-graph-progress">
    {rows.map(row=>{
      const phase=nodePhase(state,row),Badge=badges[phase]
      const src=row.image&&imageUrl(row.image)
      return <div key={row.id} style={{'--hw-row-color':phases[phase].color}}>
        {src&&<img src={src} draggable={false} alt=""/>}
        <b>{row.title}</b><Badge size="1.05em"/>
      </div>
    })}
  </div>
}

// Keep the same column order on every branch. The full-resolution sheets
// keep their captions, while these smaller frames share a readable legend.
function OverviewComparison({id,url}){
  const portrait=id==='head'||id==='hair'
  return <div className="hw-graph-pairs" data-portrait={portrait}>
    <div className="hw-graph-legend"><b>参考图</b><b>结果</b></div>
    {['front','side'].map(angle=><div key={angle} className="hw-graph-angle" data-angle={angle}>
      <div><img src={url} draggable={false} alt=""/></div>
    </div>)}
  </div>
}

// Keep the underlying card mounted so a trip to Fit all preserves drafts.
export function NodeOverview({state,pieces,node,imageUrl,phase=node.status}){
  const Icon=stages[node.id]?.[0]||Shirt
  const {kind,images,rows,caption}=overviewContent(state.nodes,node,pieces)
  const matched=kind==='matched'&&imageUrl(images[0].id)
  return <div className="hw-graph-label" data-kind={kind} aria-hidden="true">
    {matched?<OverviewComparison id={node.id} url={matched}/>:
      rows?<OverviewList state={state} rows={rows} imageUrl={imageUrl}/>:
      images?.length?<div className="hw-graph-images" data-count={images.length}>
        {images.map(({slot,id})=>{
          const src=id&&imageUrl(id)
          return <div key={slot} data-slot={slot}>
            {src?<img src={src} draggable={false} alt=""/>:<Images size="32%"/>}
          </div>
        })}
      </div>:<Icon size="1.65em" strokeWidth={1.6}/>}
    <strong>{node.title}</strong>
    <div className="hw-graph-phase">{caption&&<small>{caption}</small>}<span>{phases[phase].label}</span></div>
  </div>
}

export function NodeCard({node,state,imageUrl,act,notify,busy,downloadScan,phase=nodePhase(state,node)}){
  const {id,status,title,outputs}=node
  const [Icon,description]=stages[id]||[Shirt,'将此部件贴合到着装角色上。']
  const BadgeIcon=badges[phase]
  const [viewer,setViewer]=useState(null)
  const [reject,setReject]=useState(false)
  const [restart,setRestart]=useState(false)
  const active=state.started&&!state.paused
  const initial=id==='ideation'&&!state.started
  const fitting=isFittingBranch(id)
  const reviewingFit=active&&fitting&&status==='review'
  const preview=fitting&&!reviewingFit&&outputs['fit-preview']
  const sheet=preview||fitting&&outputs['review-sheet']
  const apparel=isApparel(id)
  const draft=apparel&&preview
  const accepted=phase==='acceptedDraft'
  const review=status==='review'&&active&&!fitting
  const reviewPreviews=review&&id==='previews'
  const step=id==='head'&&headStep(state)
  const slots=Object.entries(outputs).filter(([slot,image])=>slot!=='template'&&image!==sheet&&!proofSlot(slot))
  const hasActivity=node.agents.length>0||!!node.summary
  useEffect(()=>{setReject(false);setRestart(false)},[status,state.paused])
  function action(type){
    const event={type,nodeId:id}
    if(type==='acceptDraft')event.reviewImage=preview
    if(fitting&&(type==='approve'||type==='reject'))event.reviewImage=outputs['review-sheet']
    // The wizard reports stale comparisons outside the modal.
    act(event).catch(()=>{}).finally(()=>{if(event.reviewImage)setViewer(null)})
  }
  function thumbnail(imageId,label,gallery){
    const url=imageUrl(imageId)
    return <button type="button" className="hw-thumbnail" aria-label={'查看 '+label} title={label}
      disabled={!url} onClick={()=>{
        if(gallery)return setViewer(gallery)
        const items=[...Object.values(outputs),...node.messages.flatMap(m=>m.images)]
          .map(image=>({id:image,label:image===sheet?title+' · 参考图与结果对比':state.images[image]?.name||title}))
        const index=items.findIndex(item=>item.id===imageId)
        items[index].label=label
        setViewer({items,initial:index})
      }}>
      {url?<img src={url} draggable="false" alt={label}/>:<Images size={16}/>}
    </button>
  }
  const template=id==='previews'&&<Template id={outputs.template} disabled={busy||state.paused||status==='paused'}
      act={act} notify={notify} thumbnail={thumbnail} hasWork={slots.length>0||status==='working'}/>
  const views=id==='previews'&&<>
    {template}
    <PreviewSet outputs={outputs} thumbnail={thumbnail} started={state.started}/>
  </>
  const comparison=sheet&&<Comparison url={imageUrl(sheet)} reviewing={reviewingFit} portrait={id==='head'||id==='hair'}
    draft={draft} accepted={accepted} previous={!reviewingFit&&node.decision==='rejected'} preview={preview}
    open={()=>setViewer({items:[{id:sheet,label:title+(draft?' · 草稿':accepted?' · 草稿已确认':' · 已通过视图与贴合结果对比')}],initial:0})}/>
  const details=<>
    {step&&<div className="hw-head-step" title={step.action}>
      <ScanFace size={14}/><strong>{step.label}</strong>
      {node.surface?.meanMm!=null&&<span title="留出扫描样本上与所测候选的平均距离">
        {node.surface.meanMm.toFixed(2)} mm · {node.surface.motionFlags?
          node.surface.motionFlags+' 个标记姿势':node.surface.blinkSteps+' 项眨眼检查'}
      </span>}
    </div>}
    {phase==='handoff'&&<p>点击上方的 <strong>复制 LLM 指令</strong>，并将其粘贴到助手的对话中。</p>}
    {phase==='waiting'&&<p>指令已复制。将其粘贴到助手的对话中即可开始构建。</p>}
    {reviewPreviews?<React.Fragment key="review">
      <ReviewSheet outputs={outputs} thumbnail={thumbnail}/>
      <details className="hw-assets">
        <summary><ChevronRight size={14}/>贴合模板</summary>
        {template}
      </details>
    </React.Fragment>:id==='previews'?<Assets node={node} thumbnail={thumbnail}>{views}</Assets>:slots.length>0&&
      <div className="hw-outputs">
        {slots.map(([slot,image])=>{
          const label=slot==='comparison'&&fitting?'较早拍摄':slot==='review-sheet'?'上次对比':slot.replaceAll('-',' ')
          return <figure key={slot}>{thumbnail(image,label)}<figcaption>{label}</figcaption></figure>
        })}
      </div>}
    {id==='hair'&&<label className="hw-hair-access">
      <input type="checkbox" checked={state.allowHair} disabled={busy}
        onChange={e=>act({type:'researchHair',enabled:e.target.checked}).catch(()=>{})}/>
      <span>本次会话允许从肖像使用本地 SAFE-Hair<br/>
        <a href="./licenses/SAFE-Hair.txt" target="_blank" rel="noopener noreferrer">仅限内部非商业研究</a></span>
    </label>}
    {node.scanId&&<button type="button" className="hw-card-btn" disabled={busy}
      onClick={()=>downloadScan(node.scanId)}><Download size={14}/> 下载 Tripo 网格（.glb）</button>}
  </>
  return <article className="hw-card" aria-label={title} data-status={status} data-phase={phase}
    style={{'--hw-status':phases[phase].color}}>
    <div className="hw-card-header">
      <Icon size={17}/><h3 title={title}>{title}</h3>
      <span className="hw-card-status" role="status"><BadgeIcon size={14}/>{phases[phase].label}</span>
      {active&&['working','review','error','done','approved'].includes(status)&&
        <IconButton label="重启步骤" icon={RotateCcw} disabled={busy} onClick={()=>setRestart(!restart)}/>}
      {active&&['ready','working','review','error','paused'].includes(status)&&
        <IconButton label={status==='paused'?'继续步骤':'暂停步骤'} icon={status==='paused'?Play:Pause}
          disabled={busy} onClick={()=>action(status==='paused'?'resume':'pause')}/>}
    </div>
    {restart&&active&&<div className="hw-card-decision">
      <span>清除此工作及依赖的贴合？聊天记录会保留。</span>
      <button type="button" className="hw-card-btn" onClick={()=>setRestart(false)}>取消</button>
      <button type="button" className="hw-card-btn" disabled={busy} onClick={()=>action('restart')}>重启</button>
    </div>}
    {initial?<div className="hw-card-intro">
      <Guide copied={state.instructionsCopied}/>
      <Composer placeholder="可选 · 使用照片 1 的头发和照片 2 的外套…"
        submitLabel="开始" requireImages large disabled={busy||state.paused}
        onSubmit={({text,files})=>act({type:'start',text,files})}/>
    </div>:<>
      <div className={'hw-card-main'+(state.started?' hw-chat-main':'')}>
        {!state.started?(id==='previews'?<><p>{description}</p>{views}</>:
          <div className="hw-card-wait"><Icon size={32} strokeWidth={1.3}/><span>{description}</span></div>):
          <>
            <div className={'hw-node-info'+(reviewPreviews?' hw-review-info':sheet?' hw-fit-info':'')} key={sheet||'info'}>
              {reviewingFit&&node.legacyReview&&!sheet&&<button className="hw-card-btn" disabled={busy}
                title="将当前角色与已通过的正面和侧面视图并排拍摄" onClick={()=>action('compare')}>
                <Images size={15}/>对比当前贴合</button>}
              {apparel&&status!=='locked'?<ApparelReview node={node} nodes={state.nodes} thumbnail={thumbnail}>
                {comparison}
              </ApparelReview>:comparison}
              {(id==='result'||id==='assembly')&&state.nodes.clothing.apparel?.draft&&
                <DraftExceptions apparel={state.nodes.clothing.apparel}/>}
              {sheet?(step||slots.length>0||id==='hair'||node.scanId)&&<details className="hw-assets">
                <summary><ChevronRight size={14}/>详情{slots.length>0&&'与图像'}</summary>
                {details}
              </details>:details}
              {hasActivity&&<Activity node={node} phase={phase}/>}
            </div>
            <Conversation node={node} thumbnail={thumbnail} state={state}/>
          </>}
      </div>
      {state.started&&<div className="hw-card-controls">
        {reviewingFit&&<FitDecision title={title} busy={busy} decide={action}/>}
        {active&&fitting&&(status==='approved'||status==='done')&&<div className="hw-card-decision hw-fit-reopen">
          <button type="button" className="hw-card-btn" disabled={busy} onClick={()=>action('reject')}>请求修改</button>
        </div>}
        {reviewPreviews&&!reject&&<p className="hw-review-note">{state.tripo?'通过后将与已配对的助手启动一次付费 Tripo 头部扫描。':'通过后将解锁体形、头部、发型和服装。'}</p>}
        {review&&<div className={'hw-card-decision'+(reviewPreviews&&!reject?' hw-review-actions':'')}>
          {reject?<><span>说明需要修改的内容。</span>
            <button type="button" className="hw-card-btn" onClick={()=>setReject(false)}>取消</button>
          </>:<>
            <button type="button" className="hw-card-btn" disabled={busy} onClick={()=>setReject(true)}>{reviewPreviews?'请求修改':'拒绝…'}</button>
            <button type="button" className="hw-card-btn hw-card-approve" disabled={busy} onClick={()=>action('approve')}>
              <Check size={14}/>{reviewPreviews?'通过 10 张视图':id==='result'?'通过角色':'通过'}</button>
          </>}
        </div>}
        <Composer placeholder={review&&reject?'描述你想要的修改…':
            phase==='rejected'?'为下次贴合添加反馈…':'给助手的消息…'}
            requireText={review&&reject} disabled={busy} submitLabel={review&&reject?(reviewPreviews?'发送请求':'拒绝'):'发送'}
            onSubmit={({text,files})=>act({type:review&&reject?'reject':'message',nodeId:id,text,files})}/>
      </div>}
    </>}
    {viewer&&<Viewer {...viewer} imageUrl={imageUrl} close={()=>setViewer(null)} reviewImage={reviewingFit?sheet:draft}>
      {reviewingFit?<FitDecision title={title} busy={busy} decide={action}/>:
        <DraftDecision state={state} node={node} busy={busy} decide={action}/>}
    </Viewer>}
  </article>
}
