import {web} from '../../platform/host.js'
import {currentCompanion,ensureCompanion} from '../../platform/companion.js'
import {attr,button,div,h,icon,info,span,toggle} from '../ui.js'

const skillURL='https://github.com/azakhary/humanoit/blob/dev/mcp/SKILL.md'

function skillRow(){
  const hint=attr(info('分享 GitHub 指南，供 MCP 工具参考贴合流程。'),{'aria-live':'polite'})
  const link=attr(h('input'),{readonly:true,hidden:true,value:skillURL,'aria-label':'GitHub 技能链接'})
  const copy=button('复制技能链接',async()=>{
    try{
      await navigator.clipboard.writeText(skillURL)
      link.hidden=true
      hint.textContent='链接已复制，请粘贴到你的助手对话中。'
    }catch{
      link.hidden=false
      link.focus()
      link.select()
      hint.textContent='请复制已选中的链接，并粘贴到你的助手对话中。'
    }
  },'Copy','secondary')
  return div('setting-row',div('',h('h3','','助手技能'),hint,link),copy)
}

export function mcpPage(session,handoff){
  const status=attr(span('mcp-status'),{role:'status'})
  const connection=h('h3')
  const message=attr(info(''),{'aria-live':'polite'})
  function grant(scope,label,details){
    const toggleRow=toggle(label,false,allowed=>{
      const who=session.paired?'已连接的助手':'已保存的助手'
      if(allowed&&session.linked&&!window.confirm('允许'+who+details+'吗？')){
        input.checked=false
        return
      }
      session.setPermission(scope,allowed)
      updateControls()
    })
    const input=toggleRow.querySelector('input')
    const row=div('setting-check',toggleRow,info(details+'。'))
    return {input,row}
  }
  const control=grant('control','允许控制编辑器','读取测量值、贴合造型、调整服装和发型外观、打开面板，以及更改颜色和预览渲染')
  const capture=grant('capture','允许截取视口','发送角色截图和扫描视图，并与拥有向导 ID 的助手共享“新建角色”的对话和图像')
  const files=grant('files','允许访问项目文件','列出、打开和保存项目，加载发型，贴合网格，并在项目文件夹中写入 GLB 文件')
  function updateControls(){
    const enabled=control.input.checked
    for(const {input} of [capture,files]){
      if(!enabled)input.checked=false
      input.disabled=!enabled||control.input.disabled
    }
  }
  const enable=launcher=>session.enable(control.input.checked,launcher,{files:files.input.checked,capture:capture.input.checked})
  const lifetime=new AbortController()
  const action=button('启用 MCP',async()=>{
    if(session.enabled)return session.disable()
    if(!web)return enable()
    const {signal}=lifetime
    action.disabled=control.input.disabled=true
    updateControls()
    status.classList.remove('error')
    action.setAttribute('aria-busy','true')
    action.firstElementChild.replaceWith(icon('LoaderCircle'))
    status.textContent='正在检查伴侣服务…'
    try{
      const ready=await ensureCompanion('mcp',{signal})
      if(signal.aborted)return
      const launcher=currentCompanion().services.mcp
      if(!ready||!launcher?.available){
        status.classList.add('error')
        status.textContent=launcher?.reason||'MCP 已关闭。请连接伴侣服务后重试。'
        return
      }
      enable(launcher)
    }catch{
      status.classList.add('error')
      status.textContent='无法连接伴侣服务。请确认其正在运行后重试。'
    }finally{
      action.disabled=control.input.disabled=false
      action.removeAttribute('aria-busy')
      action.firstElementChild.replaceWith(icon('Link2'))
      updateControls()
    }
  },'Link2','secondary')
  async function copyPairing(){
    let line
    try{line=await (handoff?handoff.text():session.pairingLine())}
    catch(error){message.textContent=error.message;return}
    if(!line)return
    try{
      await navigator.clipboard.writeText(line)
      handoff?.copied()
      message.textContent=handoff?'已复制。请关闭设置，并粘贴到你信任的助手中以开始或继续构建。':
        '已复制。请粘贴到你信任的本地助手中。'
    }catch{
      manual.value=line
      manual.hidden=false
      manual.select()
      message.textContent='请复制已选中的说明，关闭设置后粘贴到你信任的本地助手中。'
    }
  }
  const copy=button(handoff?'复制配对与向导说明':'复制说明',copyPairing,'Copy','primary')
  const manual=attr(h('textarea'),{readonly:true,'aria-label':'一次性配对说明'})
  manual.oncopy=()=>{
    if(manual.value&&manual.selectionStart===0&&manual.selectionEnd===manual.value.length)handoff?.copied()
  }
  const retry=info('使用已复制的说明开始配对，并在浏览器中允许本地网络访问。请确认助手使用的是上方显示的端口。')
  const pair=div('mcp-pair',h('h3','','配对你的助手'),
    info('将说明粘贴到这台电脑上的 MCP 客户端中。一次性代码将在五分钟后过期。请仅与你信任的助手分享。'),
    handoff&&info('包含向导构建请求和一次性配对代码。请允许控制编辑器和截取视口，以便处理你的参考图。'),
    copy,manual,message,retry)
  const savedTitle=h('h3'),savedDetails=info('')
  const renew=button('续期配对并复制',()=>{
    if(!session.linked||session.paired)return
    session.replacePairing()
    return copyPairing()
  },'RefreshCw','secondary')
  const replace=button('配对另一个助手',()=>session.replacePairing(),'Link2','link')
  const saved=div('mcp-pair',savedTitle,savedDetails,
    button('复制重新连接说明',async()=>{
      try{
        await navigator.clipboard.writeText(await session.pairingLine())
        savedHint.textContent='已复制。请粘贴到助手中以重新连接。'
      }catch{savedHint.textContent='请允许访问剪贴板后重试。'}
    },'Copy','secondary'),
    renew,replace)
  const savedHint=attr(info(''),{'aria-live':'polite'})
  saved.append(savedHint)
  const content=div('mcp-page',
    div('setting-row',div('',connection,status,info('MCP 及这些权限会自动保存在此浏览器中。')),action),
    pair,saved,skillRow(),
    control.row,capture.row,files.row,
    info('打开同一个项目并启动同一个本地助手即可自动重新连接。禁用 MCP 可撤销访问权限。关闭设置后才允许进行编辑。'))
  function refresh(){
    connection.textContent='本地连接'+(session.enabled?' · 端口 '+session.port:'')
    status.textContent=session.status
    status.classList.toggle('error',session.retrying||!session.enabled&&session.status!=='Off')
    control.input.checked=session.control
    capture.input.checked=session.capture
    files.input.checked=session.files
    updateControls()
    action.lastElementChild.textContent=session.enabled?'禁用 MCP':'启用 MCP'
    saved.hidden=!session.enabled||!session.linked
    savedTitle.textContent=session.paired?'已连接的助手':'重新连接你的助手'
    savedDetails.textContent=session.paired?'重启后使用相同的配置。':
      (session.legacyPairing?'此旧版连接需要使用原来的助手。':'使用相同的配置启动助手。')+
      '如果提示没有已保存的配对，请续期一次。这会替换旧链接并保留你的权限'+(handoff?'和向导进度。':'。')
    renew.hidden=session.paired
    replace.hidden=!session.paired
    if(saved.hidden)savedHint.textContent=''
    pair.hidden=!session.enabled||session.paired||session.linked
    retry.hidden=!session.retrying
    if(pair.hidden){
      manual.hidden=true
      manual.value=message.textContent=''
    }
  }
  refresh()
  session.changes.addEventListener('change',refresh)
  return {id:'mcp',title:'AI 助手（MCP）',scope:'此浏览器',fields:[],content,
    aliases:'llm agent automation bridge model context protocol skill github',
    dispose:()=>{lifetime.abort();session.changes.removeEventListener('change',refresh)}}
}
