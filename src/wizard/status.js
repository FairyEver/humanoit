// The coordinator reports once a minute. A missed report gets one interval
// of grace. Never advance the revision or interrupt work to refresh the UI.
export const reportLifetime=120000
export function workActivity(node,now=Date.now()){
  if(node.job)return 'working'
  if(node.waiting)return 'queued'
  if(!node.reportedAt||now-node.reportedAt>=reportLifetime)return 'inactive'
  return 'working'
}

export function nodePhase(state,node,now){
  const {status}=node
  if(status==='approved'&&node.apparel?.draft)return 'acceptedDraft'
  if(state.paused&&['ready','working','review'].includes(status))return 'paused'
  if(status==='working')return workActivity(node,now)
  if(status==='ready'&&node.decision==='rejected')return 'rejected'
  if(node.id==='ideation'&&status==='ready'&&!node.summary&&!node.outputs.master){
    if(state.instructionsCopied)return state.started?'waiting':'copied'
    if(state.started)return 'handoff'
  }
  return status
}

export const phases={
  locked:{label:'已锁定',color:'#645b54'},
  ready:{label:'就绪',color:'#86bebf'},
  handoff:{label:'复制指令',color:'#94bbff'},
  copied:{label:'指令已复制',color:'#ff9f47'},
  waiting:{label:'等待代理',color:'#ff9f47'},
  queued:{label:'排队中',color:'#ffb869'},
  inactive:{label:'暂无更新',color:'#aca8a4'},
  working:{label:'进行中',color:'#59a9ff'},
  review:{label:'等待审核',color:'#ffd363'},
  paused:{label:'已暂停',color:'#c6a4ff'},
  rejected:{label:'已拒绝',color:'#ff7870'},
  error:{label:'需要处理',color:'#ff8077'},
  acceptedDraft:{label:'草稿已确认',color:'#ffb869'},
  approved:{label:'已通过',color:'#76d7a0'},
  done:{label:'已完成',color:'#76d7a0'}
}

export function workflowLabel(state,phase){
  const nodes=Object.values(state.nodes)
  const current=n=>phase?.[n.id]??nodePhase(state,n)
  const count=status=>nodes.filter(n=>current(n)===status).length
  if(state.paused)return '已暂停'
  if(state.nodes.result.status==='approved')return count('acceptedDraft')?'已通过 · 包含服装草稿':'已通过'
  if(!state.started)return state.instructionsCopied?'指令已复制 · 添加参考图':'添加参考图以开始'
  const rejected=nodes.filter(n=>current(n)==='rejected')
  if(rejected.length)return rejected.length===1?rejected[0].title+' 已被拒绝':rejected.length+' 个步骤已被拒绝'
  if(count('error'))return count('error')===1?'1 项需要处理':count('error')+' 项需要处理'
  if(count('review'))return count('review')+' 项等待审核'
  const activity=[['working','项进行中'],['queued','项等待中'],['inactive','项暂无更新']]
    .map(([key,label])=>count(key)?count(key)+' '+label:null).filter(Boolean)
  if(activity.length)return activity.join(' · ')
  const first=current(state.nodes.ideation)
  if(first==='handoff')return '参考图已保存 · 复制 LLM 指令'
  if(first==='waiting')return '指令已复制 · 等待代理'
  if(count('paused'))return '步骤已暂停'
  return '等待代理'
}
