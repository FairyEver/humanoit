import {mcpPorts} from '../../companion/ports.mjs'
import {commands,editorSuspend,endpoint,maxInput,maxOutput,permission,port,proof,request,requestEnvelope,sign,signingKey} from './protocol.js'
import {clearPendingFit,CommandError,runEditorCommand} from './editor.js'
import {forgetKey,preference,preferences,remember,rememberKey,restoreKey} from './session-store.js'
import {web} from '../platform/host.js'
import {currentCompanion,ensureCompanion} from '../platform/companion.js'

const duration=5*60_000
const devServer=typeof __HUMANOIT_DEV_MCP__==='undefined'?null:__HUMANOIT_DEV_MCP__
export function editorSession(ctx){
  const changes=new EventTarget()
  let active=null,message='已关闭',restoring=false,closing=false
  function update(value){
    message=value
    changes.dispatchEvent(new Event('change'))
  }
  function connected(){
    update('已连接 · '+(active.access==='control'?'编辑器控制':'仅检查')+
      (active.saved?'':' · 浏览器存储不可用，配对仅在此标签页有效'))
  }
  function openingProject(signal){
    return !!signal&&!signal.aborted&&active?.job?.name==='humanoit_open_project'&&active.job.abort.signal===signal
  }
  function setPermission(scope,allowed){
    // These checkboxes are preferences even before the first Enable click.
    // A saved preference alone never opens a connection.
    const current=active?null:preferences(ctx)
    if(current?.enabled)return update(message)
    const target=active??{
      link:current?.link??crypto.randomUUID(),port:current?.port??port,
      access:current?.control?'control':'inspect',capture:!!current?.capture,files:!!current?.files
    }
    if(scope==='control'){
      target.access=allowed?'control':'inspect'
      if(!allowed)target.files=target.capture=false
    }else if(target.access==='control'&&['files','capture'].includes(scope))target[scope]=allowed
    else return
    if(!active)return update(remember(ctx,target,false)?'已关闭':'浏览器存储不可用，无法保存偏好设置。')
    active.folder=ctx.files.folderId
    active.remembered=remember(ctx,active,true)
    if(!active.remembered)active.saved=false
    if(!allowed){
      // A wizard provider job may outlive its scheduling command.
      if(scope!=='files'){
        active.wizard.abort()
        active.wizard=new AbortController()
      }
      active.scans.abort()
      active.scans=new AbortController()
      if(scope==='control'||scope===active.job?.grant||scope==='capture'&&active.job?.name==='humanoit_head_overview')
        active.job?.abort.abort()
      if(scope!=='capture')clearPendingFit(ctx)
    }
    if(active.paired)connected()
    else update(message)
  }
  function stop(reason,code=1000,keepJobs=false){
    const old=active
    active=null
    old?.job?.abort.abort()
    if(!keepJobs){
      old?.wizard.abort()
      old?.scans.abort()
    }
    clearPendingFit(ctx)
    old?.release?.()
    clearTimeout(old?.handshake)
    clearTimeout(old?.expiry)
    clearTimeout(old?.retry)
    if(old?.socket&&old.socket.readyState<WebSocket.CLOSING)old.socket.close(code)
    update(reason)
  }
  function leaveProject(){
    // A project change ends authority over its scene. Only Disable MCP
    // should also turn off the user's startup preference.
    if(active)stop('项目已更改',editorSuspend)
  }
  function disable(reason='已关闭'){
    if(active){
      remember(ctx,active,false)
      forgetKey(active.link)
    }
    stop(reason)
  }
  function rememberProject(){
    if(active?.paired&&active.key&&active.origin===ctx.origin)
      return rememberKey(ctx,active,active.key,active.previous)
  }
  async function dispatch(session,socket,{id,name,args,api}){
    const send=fields=>{
      if(session!==active||socket.readyState!==WebSocket.OPEN)return
      const packet=JSON.stringify({id,...fields})
      if(packet.length>maxOutput||packet.length>maxOutput/3&&new TextEncoder().encode(packet).length>maxOutput)
        socket.send(JSON.stringify({id,error:'结果过大。请请求更小的拍摄或分页。'}))
      else socket.send(packet)
    }
    if(session.job)return send({error:'请等待当前编辑器命令完成。'})
    const poll=name==='humanoit_wizard_poll'
    if(!poll&&name!=='humanoit_inspect'){
      if(commands[name].handler==='wizard'&&session.pollRequired)
        return send({error:'编辑器已重新打开。继续之前请重新轮询当前向导，并检查项目及被中断的任务。'})
      if(session.recheck)return send({error:'编辑器已重新打开。继续之前请先检查它，并检查项目及被中断的任务。'})
    }
    if((session.recheck||session.pollRequired)&&poll)args={wizardId:args?.wizardId}
    const abort=new AbortController()
    const projectAccess=name==='humanoit_wizard_poll'||(name==='humanoit_wizard_update'&&args?.event?.type==='scan')
    const signal=commands[name].handler==='wizard'?
      AbortSignal.any([abort.signal,(projectAccess?session.scans:session.wizard).signal]):abort.signal
    session.job={name,grant:permission(name,args),abort}
    let timer,stage='处理中…'
    const progress=label=>{
      if(signal.aborted||session.job?.abort!==abort)return
      if(label)stage=String(label).slice(0,180)
      send({progress:stage})
    }
    try{
      if(commands[name].handler){
        if(!api)throw new CommandError('请更新伴侣服务以使用此工具。')
        timer=setInterval(progress,5000)
      }
      const result=await runEditorCommand(ctx,session.access,name,args,{files:session.files,capture:session.capture,signal,progress,transfer:session.wizard.signal})
      await ctx.files.recovery?.flush()
      signal.throwIfAborted()
      if(name==='humanoit_inspect'||poll)session.recheck=false
      if(poll)session.pollRequired=false
      if(openingProject(signal)){
        clearPendingFit(ctx)
        session.origin=ctx.origin
        await rememberProject()
      }
      // Preserve the original snapshot shape for older Companion builds.
      if(!api){
        delete result.busyReason
        delete result.files
        delete result.capture
      }
      send({result})
    }catch(e){
      const error=signal.aborted?'访问权限已撤销。重试前请先检查编辑器。':
        e instanceof CommandError?e.message.slice(0,180):'无法运行此编辑器命令。'
      send({error})
    }finally{
      clearInterval(timer)
      if(session.job?.abort===abort)session.job=null
      if(session===active&&ctx.origin!==session.origin)leaveProject()
    }
  }
  function retry(session){
    if(active!==session)return
    session.retrying=true
    update(!session.key?'无法连接桥接 · 每 2.5 秒重试':
      session.profile?'正在等待助手 · 自动重新连接':'正在等待原助手 · 若配对缺失请续订')
    clearTimeout(session.retry)
    session.retry=setTimeout(()=>connect(session),2500)
  }
  function connect(session){
    if(session!==active)return
    if(!session.key&&Date.now()>=session.until)return expire(session)
    let socket
    try{socket=session.socket=new WebSocket('ws://127.0.0.1:'+session.port+endpoint)}
    catch{return update('此浏览器已阻止本地连接。')}
    const nonce=crypto.randomUUID()
    const current=()=>active===session&&session.socket===socket
    let checking=false
    session.handshake=setTimeout(()=>{
      if(current()&&!session.paired&&socket.readyState<WebSocket.CLOSING)socket.close(editorSuspend)
    },10000)
    socket.onopen=()=>{if(current())socket.send(JSON.stringify({nonce}))}
    socket.onclose=()=>{
      if(!current())return
      clearTimeout(session.handshake)
      session.socket=null
      if(session.paired){
        session.paired=false
        session.recheck=session.pollRequired=true
        session.job?.abort.abort()
        session.job=null
        clearPendingFit(ctx)
      }
      // An outage is not a revocation. Leave previously authorized browser
      // jobs alone, and never replay what was in flight on this socket.
      retry(session)
    }
    socket.onmessage=async({data})=>{
      if(!current())return
      try{
        if(ctx.origin!==session.origin)return leaveProject()
        if(typeof data!=='string'||data.length>(session.paired?maxInput:4096))throw Error()
        const packet=JSON.parse(data)
        if(!session.paired){
          if(checking||(!session.key&&Date.now()>=session.until))throw Error()
          checking=true
          const packetProof=proof.parse(packet)
          let secret=session.key||session.pending||session.code
          if(await sign(secret,nonce,'bridge')!==packetProof.signature){
            // The page may have closed between storing the next proof
            // and the bridge receiving our previous reply.
            secret=session.previous
            if(!secret||await sign(secret,nonce,'bridge')!==packetProof.signature)throw Error()
          }
          const [signature,next]=await Promise.all([
            sign(secret,nonce,'editor'),sign(secret,nonce,'wizard-reload').then(signingKey)
          ])
          if(!current()||socket.readyState!==WebSocket.OPEN)return
          // Commit the rotating, non-exportable proof before authorizing
          // any work. Closing immediately after pairing must be recoverable.
          session.saved=await rememberKey(ctx,session,next,session.key&&secret)
          if(!current()||socket.readyState!==WebSocket.OPEN)return
          if((!session.key&&Date.now()>=session.until)||ctx.origin!==session.origin)throw Error()
          socket.send(JSON.stringify({signature}))
          session.paired=true
          session.retrying=false
          session.previous=session.key&&secret
          session.key=next
          session.pending=session.code=null
          clearTimeout(session.handshake)
          clearTimeout(session.expiry)
          connected()
          return
        }
        const command=request.safeParse(packet)
        if(!command.success){
          // A newer server may advertise a tool this tab has not loaded.
          // Reject only that request, without turning off MCP or its grants.
          const {id}=requestEnvelope.parse(packet)
          socket.send(JSON.stringify({id,error:'此编辑器版本不支持该命令。请检查服务器和编辑器版本，并保留当前配对。'}))
          return
        }
        if(session.previous){
          // The first authenticated request confirms the bridge rotated.
          session.previous=null
          rememberProject()
        }
        await dispatch(session,socket,command.data)
      }catch{
        if(!current())return
        if(session.paired)return disable('意外的编辑器协议。请重新配对。')
        // A different process listening on this port has no access. The
        // user can pair afresh without losing their permission choices.
        socket.close(1000)
        update('无法验证此助手。请复制新的配对说明。')
      }
    }
  }
  function expire(session){
    if(session!==active||session.paired||session.key)return
    clearTimeout(session.retry)
    const {socket}=session
    session.socket=session.retry=session.code=session.pending=null
    forgetKey(session.link)
    session.retrying=false
    if(socket&&socket.readyState<WebSocket.CLOSING)socket.close(1000)
    update('配对码已过期 · 请复制新配对码的说明')
  }
  function start(settings,launcher,ticket,jobs){
    const {link,port,control,capture,files}=settings
    const session=active={
      link,port,launcher,folder:ctx.files.folderId,access:control?'control':'inspect',files:control&&files,capture:control&&capture,
      wizard:jobs?.wizard??new AbortController(),scans:jobs?.scans??new AbortController(),origin:ctx.origin,
      key:ticket?.until?null:ticket?.key,previous:ticket?.previous,recheck:!!(ticket||jobs),pollRequired:!!(ticket||jobs),
      profile:ticket?ticket.profile===true:true
    }
    session.remembered=remember(ctx,session,true)
    if(ticket?.until){
      session.pending=ticket.key
      session.until=ticket.until
      session.expiry=setTimeout(()=>expire(session),ticket.until-Date.now())
      update('正在等待本地 MCP 桥接')
      connect(session)
    }else if(ticket){
      update('正在重新连接已配对的助手…')
      connect(session)
    }else update('可以配对 · 请复制下方说明')
    return session
  }
  // Only one tab should retry a trusted connection. Otherwise a second
  // editor window could take over while the original is reloading.
  function own(session){
    return new Promise(resolve=>{session.release=resolve})
  }
  function enable(control,launcher,{files=false,capture=false}={},jobs){
    if(active)return
    const prev=preferences(ctx)
    if(prev)forgetKey(prev.link)
    const session=start({link:crypto.randomUUID(),port:mcpPorts.includes(launcher?.port)?launcher.port:port,
      control,capture,files},launcher,undefined,jobs)
    navigator.locks?.request('humanoit.mcp.'+session.link,()=>session===active?own(session):undefined)
  }
  async function restore(){
    if(active||closing||restoring)return
    const settings=preferences(ctx)
    if(!settings?.enabled)return
    const origin=ctx.origin
    restoring=true
    try{
      let launcher
      if(web){
        if(!await ensureCompanion('connection',{interactive:false})){
          update('请重新连接伴侣服务以恢复 MCP')
          return
        }
        await ensureCompanion('mcp',{interactive:false})
        launcher=currentCompanion().services.mcp
      }
      const ticket=await restoreKey(ctx,settings)
      if(web&&!launcher?.available&&!ticket)return update('请连接伴侣服务以恢复 MCP')
      function resume(lock){
        if(active||closing||origin!==ctx.origin)return
        const latest=preferences(ctx)
        if(!latest?.enabled||latest.link!==settings.link)return
        if(!lock)return update('MCP 已在另一个编辑器标签页中启用')
        if(!ticket&&launcher?.available)latest.port=launcher.port
        const session=start(latest,launcher,ticket)
        return own(session)
      }
      if(navigator.locks)navigator.locks.request('humanoit.mcp.'+settings.link,{ifAvailable:true},resume)
      else resume(true)
    }catch{update('无法恢复 MCP。请启用后重新配对。')}
    finally{restoring=false}
  }
  window.addEventListener('storage',event=>{
    if(event.key!==preference&&event.key!==null)return
    const latest=preferences(ctx)
    if(active&&(!latest?.enabled||latest.link!==active.link))stop('MCP 设置已在另一个标签页中更改')
  })
  window.addEventListener('humanoit-companion-disconnected',()=>{
    if(web&&active)stop('伴侣服务已断开连接',editorSuspend)
  })
  window.addEventListener('humanoit-companion-changed',()=>{
    if(web&&ctx.origin&&currentCompanion()?.connected)restore()
  })
  window.addEventListener('humanoit-projects-changed',()=>{
    // Reauthorizing the same Projects folder also emits this event.
    if(active?.files&&active.folder!==ctx.files.folderId)setPermission('files',false)
    else update(message)
  })
  window.addEventListener('pagehide',()=>{
    closing=true
    stop('已关闭',editorSuspend)
  })
  window.addEventListener('pageshow',event=>{
    if(event.persisted){closing=false;restore()}
  })
  function replacePairing(){
    if(!active)return
    const {launcher,access,files,capture}=active
    const chosen=launcher?.available?launcher:{...launcher,port:active.port}
    // Renewing a missing local record must not cancel authorized jobs
    // that are still running in this tab. Disable still revokes them.
    const jobs=active.key&&!active.paired?{wizard:active.wizard,scans:active.scans}:null
    if(jobs)stop('正在续订配对…',editorSuspend,true)
    else disable()
    enable(access==='control',chosen,{files,capture},jobs)
  }
  function launchLine(){
    const {launcher,profile,link}=active
    const server=launcher?.command?launcher:devServer
    const args=profile?['--profile='+link]:[]
    return server?'请为此编辑器使用以下确切配置的 Humanoit MCP stdio 服务器 '+
      JSON.stringify({command:server.command,args:[...server.args,location.origin,...args]}):
      '请从受信任的 Humanoit 代码副本中使用本地 MCP stdio 服务器（node mcp/server.mjs '+
      [location.origin,...args].join(' ')+'，并将脚本解析为绝对路径）'
  }
  return {
    enable,disable,replacePairing,restore,leaveProject,rememberProject,setPermission,openingProject,changes,
    // An explicit preview approval can start the opted-in scan. Use the
    // same revocable signal as a scan launched through the paired client.
    get scanSignal(){
      if(active?.paired&&active.access==='control'&&active.capture&&active.files)return active.scans.signal
    },
    get linked(){return !!active?.key},
    get legacyPairing(){return !!active?.key&&!active.profile},
    get files(){return active?!!active.files:!!preferences(ctx)?.files},
    get capture(){return active?!!active.capture:!!preferences(ctx)?.capture},
    get port(){return active?.port},
    get retrying(){return !!active?.retrying&&!active.paired},
    get status(){return message},
    get enabled(){return !!active},
    get control(){return active?active.access==='control':!!preferences(ctx)?.control},
    get paired(){return !!active?.paired},
    async pairingLine(){
      if(!active)return ''
      if(active.key)return launchLine()+
        '。请使用一个采用此确切配置的服务器'+(active.profile?'，包含 --profile':'，并使用原始客户端名称')+
        '。调用 humanoit_inspect 并允许自动重新连接。如果服务器报告此配置没有已保存的配对，请让我在 AI 助手设置中点击一次“续订配对并复制”。仅在收到新的说明时调用 humanoit_pair。保留当前向导，切勿重放命令。'
      if(active.pending||active.code&&Date.now()>=active.until)expire(active)
      if(!active.code){
        const session=active
        const code=session.code=crypto.randomUUID()
        session.until=Date.now()+duration
        session.expiry=setTimeout(()=>expire(session),duration)
        // A reload while waiting for the first connection should still
        // accept the copied code for the remainder of its original lifetime.
        session.storing=signingKey(code).then(key=>{
          if(session===active&&session.code===code&&!session.paired)
            return rememberKey(ctx,session,key,undefined,session.until)
        }).catch(()=>{})
        session.retry=setTimeout(()=>connect(session),2000)
        update('正在等待本地 MCP 桥接')
      }
      // A user can reload as soon as the clipboard reports success.
      const session=active
      await session.storing
      if(active!==session||!session.code)throw Error('配对已更改。请重新复制当前说明。')
      return launchLine()+
        ' 运行在这台电脑上。阅读 humanoit://guide，使用配对码 '+active.code+
        (active.launcher||active.port!==port?' 和端口 '+active.port:'')+
        ' 调用 humanoit_pair，然后调用 humanoit_inspect。立即继续我提供的任何任务，包括向导构建。'+
        '如果我仅请求建立连接，请确认连接而不要编辑。切勿保存配对码。'
    }
  }
}
