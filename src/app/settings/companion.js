import {attr,button,div,h,info,span,toggle} from '../ui.js'
import {currentCompanion,ensureCompanion} from '../../platform/companion.js'
import {hairSetup} from '../../hair-studio/setup.js'
import {projectStore} from '../project-catalog.js'

function projectFolder(signal){
  const name=info(''),error=attr(info(''),{role:'alert'})
  const actions=div('companion-folders')
  const run=fn=>async()=>{
    actions.inert=true
    error.textContent=''
    try{await fn()}catch(e){error.textContent=e.message}
    finally{actions.inert=false}
  }
  const choose=button('选择项目文件夹',run(projectStore.choose),'FolderOpen','secondary')
  const grant=button('允许访问',run(projectStore.authorize),'Link2','secondary')
  const forget=button('忘记文件夹',run(projectStore.forget),'Unlink','link','移除连接并保留所有项目文件')
  actions.append(grant,choose,forget)
  function refresh(){
    const folder=projectStore.projectsName
    const note=!projectStore.connected?' · 需要访问权限':projectStore.sessionOnly?' · 仅本次会话':''
    name.textContent=folder?folder+note:'在此处选择文件夹，或在打开、保存项目时选择。'
    choose.lastElementChild.textContent=folder?'更改项目文件夹':'选择项目文件夹'
    grant.hidden=!folder||projectStore.connected
    forget.hidden=!folder
  }
  window.addEventListener('humanoit-projects-changed',refresh,{signal})
  refresh()
  return div('mcp-pair',h('h3','','项目文件夹'),name,actions,error)
}

export function companionPage(session,change){
  const companion=currentCompanion()
  const lifetime=new AbortController()
  const {signal}=lifetime
  const status=attr(span('mcp-status'),{role:'status'})
  const hair=hairSetup(signal)
  const services=[['cloth','定制布料'],['garment','版型服装'],['voice','语音']]
  const names={metal:'Metal',cuda:'CUDA',cpu:'CPU'}
  const action=button('连接',async()=>{
    if(companion.connected)companion.disconnect()
    else await ensureCompanion('connection',{signal})
  },'Link2','secondary')
  const check=button('检查此电脑',async()=>{
    check.disabled=true
    check.lastElementChild.textContent='正在测试本地求解器…'
    try{await Promise.all([companion.checkNative(signal),load()])}
    finally{
      check.disabled=false
      check.lastElementChild.textContent='检查此电脑'
    }
  },'RefreshCw','secondary')
  const list=attr(div(''),{'aria-live':'polite'})
  const results=div('mcp-pair',h('h3','','本地处理'),list,check,
    info('将使用示例数据测试。首次检查最多可能需要一分钟。'))
  const remember=toggle('记住此连接',session.draft.rememberCompanion,value=>change('rememberCompanion',value))
  const hint=info('')
  const content=div('mcp-page',
    div('setting-row',div('',h('h3','','Humanoit 伴侣服务'),status),action),
    div('setting-check',remember,hint),
    projectFolder(signal),hair.card,results,info('断开连接后，已提交的 AI 任务仍可能继续完成。'))
  let connected=false
  async function load(){
    if(!companion.connected)return
    if(!companion.enabled('hair'))await companion.checkNative(signal,['hair'])
    return hair.load()
  }
  function refresh(){
    if(!session.dirty('rememberCompanion'))remember.querySelector('input').checked=companion.remember
    const paired=!connected&&companion.connected
    connected=companion.connected
    if(paired&&content.isConnected&&!content.closest('[hidden]'))load()
    results.hidden=!connected
    hint.textContent=connected&&companion.supportsRemember===false?
      '请更新伴侣服务，以便其重启后能自动重新连接。':
      '在此浏览器中自动重新连接，直到你选择“断开连接”。清除站点数据会移除已保存的连接信息。'
    status.textContent=connected?'已连接到此电脑':'未连接'
    action.lastElementChild.textContent=connected?'断开连接':'连接'
    list.replaceChildren(...services.map(([key,title])=>{
      const result=companion.services[key]
      const name=key==='cloth'&&result?.backend==='metal'?'Metal + CPU':names[result?.backend]
      const label=!result?'未检查':result.available?name:'不可用'
      return div('setting-row',div('',h('h3','',title),result?.reason&&info(result.reason)),span('',label))
    }))
  }
  window.addEventListener('humanoit-companion-changed',refresh,{signal})
  refresh()
  return {id:'companion',title:'伴侣服务',scope:'此浏览器',fields:['rememberCompanion'],content,
    aliases:'projects folder directory remember connection local server install connect hardware gpu metal cuda cpu solver safe-hair hair generation',load,dispose:()=>lifetime.abort()}
}
