import {createRoot} from 'react-dom/client'
import {flushSync} from 'react-dom'
import {Activity,useEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react'
import {Pause,Play,Plus,Workflow,X} from 'lucide-react'
import {Graph} from './Graph.jsx'
import {Setup} from './Setup.jsx'
import {approveApparel,approveViews,compareExisting,dispatch,downloadScan,imageUrl,newWizard,openWizard,snapshot,subscribe} from './controller.js'
import {isApparel} from './apparel.js'
import {wizardInstructions} from './handoff.js'
import {nodePhase,reportLifetime,workflowLabel} from './status.js'
import './wizard.css'

// One clock for the header, navigation, cards and wires. Sleep until the
// earliest report expires, even when there are no new wizard events.
function usePhases(state){
  const [tick,recheck]=useState(0)
  const phase=useMemo(()=>{
    const now=Date.now()
    return Object.fromEntries(Object.values(state.nodes).map(n=>[n.id,nodePhase(state,n,now)]))
  },[state,tick])
  useEffect(()=>{
    const reports=Object.values(state.nodes).filter(n=>phase[n.id]==='working'&&!n.job)
    if(!reports.length)return
    const expires=Math.min(...reports.map(n=>n.reportedAt))+reportLifetime
    const timer=setTimeout(()=>recheck(value=>value+1),Math.max(0,expires-Date.now()))
    return ()=>clearTimeout(timer)
  },[phase,state])
  return phase
}

function Wizard({ctx,close}){
  const state=useSyncExternalStore(subscribe,snapshot)
  const [busy,pending]=useState(false)
  const [message,setMessage]=useState('')
  const timer=useRef(),navigation=useRef()
  useEffect(()=>{
    if(!message)return
    const clear=()=>setMessage('')
    window.addEventListener('pointerdown',clear,{capture:true,once:true})
    return ()=>window.removeEventListener('pointerdown',clear,true)
  },[message])
  useEffect(()=>{
    setMessage('')
    return ()=>clearTimeout(timer.current)
  },[state.id])
  function notify(text){
    setMessage(text)
    clearTimeout(timer.current)
    timer.current=setTimeout(()=>setMessage(''),6000)
  }
  async function act(event){
    pending(true)
    try{
      const approving=event.type==='approve'&&event.nodeId==='previews'
      const apparel=event.type==='acceptDraft'||event.type==='approve'&&(isApparel(event.nodeId)||['assembly','result'].includes(event.nodeId))
      const next=await (apparel?approveApparel(ctx,state,event):
        approving?approveViews(ctx,state):
        event.type==='compare'?compareExisting(ctx,state,event.nodeId):
        event.type==='new'?newWizard():dispatch(event))
      if(event.type==='reject'&&next.nodes[event.nodeId].decision==='rejected')
        notify(next.nodes[event.nodeId].title+' 已驳回。你的反馈与其他贴合方案已保存。')
      if(event.type==='start'&&!next.instructionsCopied)notify('参考图已保存。请复制上方的 LLM 指令并粘贴到助手的对话中。')
      if(approving)notify(next.nodes.head.job==='scan'?'10 个视角已通过。Tripo 正在构建头部网格。':
        next.tripo?'10 个视角已通过。请在「头部」查看下一步扫描：':'10 个视角已通过。体形、头部、发型和服装已准备好，可供你的助手使用。')
      return next
    }catch(error){
      notify(error.message)
      throw error
    }finally{pending(false)}
  }
  const submit=event=>act(event).catch(()=>{})
  function replace(){
    if(confirm('要清空此新建角色向导及其私有附件吗？已保存的编辑器项目和导出的文件仍保留在磁盘上。'))
      submit({type:'new'})
  }
  const props={state,busy,act,imageUrl,downloadScan,notify}
  const complete=state.nodes.result.status==='approved'
  const phase=usePhases(state)
  const label=workflowLabel(state,phase)
  const reviews=state.paused?[]:Object.values(state.nodes).filter(node=>node.status==='review')
  const reviewing=reviews[0]
  const reviewLabel=reviewing&&({previews:'审核 10 个视角',ideation:'审核人像',result:'审核角色'}[reviewing.id]||'审核 '+reviewing.title)
  // Settings and the wizard share the same build request. Generate its
  // contents on demand so a pairing secret never becomes part of state.
  const handoff={
    id:state.id,
    text:()=>wizardInstructions(state.id,location.origin,ctx.assistant),
    copied:()=>{
      if(!snapshot().instructionsCopied)
        dispatch({type:'instructionsCopied',wizardId:state.id}).catch(error=>notify(error.message))
    }
  }
  useEffect(()=>{
    ctx.wizardHandoff=handoff
    return ()=>{delete ctx.wizardHandoff}
  },[ctx,state.id])
  return <>
    <header className="hw-header">
      <Workflow size={16}/><h2>新建角色向导</h2>
      {reviews.length>1?<select className="hw-review-link" aria-label="审核已提交的贴合方案" value=""
          onChange={e=>navigation.current?.(e.target.value)}>
        <option disabled value="">审核 {reviews.length} 个贴合方案</option>
        {reviews.map(node=><option key={node.id} value={node.id}>审核 {node.title}</option>)}
      </select>:reviewing?<button className="hw-review-link" onClick={()=>navigation.current?.(reviewing.id)}>
        {reviewLabel}
      </button>:<span className="hw-state" role="status">{label}</span>}
      {state.started&&!complete&&<button className="secondary" disabled={busy}
        onClick={()=>submit({type:state.paused?'resume':'pause'})}>
        {state.paused?<Play size={14}/>:<Pause size={14}/>}{state.paused?'继续':'全部暂停'}
      </button>}
      <button className="link" aria-label="开始新建角色向导" title="开始新建角色向导" disabled={busy}
        onClick={replace}><Plus size={15}/><span>新建角色向导</span></button>
      <button className="tool" aria-label="返回编辑器" title="返回编辑器 · 向导已保存在此浏览器中" onClick={close}><X size={18}/></button>
    </header>
    <Setup key={'setup'+state.id} {...props} assistant={ctx.assistant} handoff={handoff} onSettings={ctx.preferences}
      allowGeneration={state.allowGeneration} setAllowGeneration={enabled=>submit({type:'generation',enabled})}/>
    <Graph key={state.id} navigation={navigation} phase={phase} {...props}/>
    {message&&<button className="hw-notice" role="status" onClick={()=>setMessage('')}>{message}<X size={14}/></button>}
  </>
}

function wizardWorkspace(ctx){
  const panel=document.createElement('section')
  panel.className='hw-root'
  panel.setAttribute('aria-label','新建角色向导')
  panel.ondragover=panel.ondrop=event=>{
    event.preventDefault()
    event.stopPropagation()
  }
  const content=document.createElement('div')
  content.className='hw-content'
  panel.append(content)
  const view=createRoot(content)
  // Activity retains the camera, drafts and pending files. Hiding it cleans up
  // effects, including dictation and the editor handoff, before detaching.
  function render(mode){
    flushSync(()=>view.render(<Activity mode={mode}><Wizard ctx={ctx} close={ctx.closeWizard}/></Activity>))
  }
  return {panel,render}
}

export async function showWizard(ctx){
  await openWizard()
  if(ctx.closeWizard)return
  const {root,layout,header,toast,busy}=ctx.dom
  const button=header.querySelector('.pg-open-wizard')
  const {panel,render}=ctx.wizardView??=wizardWorkspace(ctx)
  const home=document.createComment('Editor notifications')
  const wasInert=layout.inert
  if(root.classList.contains('maximized'))ctx.maximize()
  layout.inert=true
  toast.before(home)
  panel.append(toast,busy)
  root.append(panel)
  button.setAttribute('aria-pressed','true')
  button.title='返回编辑器'
  history.replaceState({...history.state,wizardOpen:true},'')
  ctx.closeWizard=()=>{
    render('hidden')
    home.replaceWith(toast,busy)
    panel.remove()
    layout.inert=wasInert
    delete ctx.closeWizard
    button.setAttribute('aria-pressed','false')
    button.title='打开新建角色向导'
    const entry={...history.state}
    delete entry.wizardOpen
    history.replaceState(entry,'')
    button.focus({preventScroll:true})
  }
  render('visible')
  panel.querySelector('.hw-graph-viewport')?.focus({preventScroll:true})
}
