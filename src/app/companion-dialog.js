import {attr,button,div,h,icon,info,span,toggle,tool} from './ui.js'
import {installInstructions} from '../platform/web/install-instructions.js'
import {editorFileSize} from './editor-file-size.js'
import {accessNotice} from './companion-access.js'
import './companion-dialog.css'

function setup(key,platform){
  if(key==='voice')return '请检查用户主目录下 Humanoit/PrivateAssets/Speech 中的模型、面部映射和 .venv。'
  if(key!=='garment'&&key!=='cloth')return ''
  if(platform==='windows')return '在已安装的伴侣服务文件夹中，使用 x64 Visual Studio 开发人员 PowerShell 运行 node companion/windows/setup.mjs。安装需要 Git、uv 和 C++ 生成工具。'
  return '在已安装的伴侣服务文件夹中运行 sh scripts/cloth-bake/setup.sh。安装需要 Git、uv 和 C++ 构建工具。'+
    (platform==='macos'&&key==='garment'?' Mac 上的版型烘焙需要 Apple 芯片。':'')
}

export function commandPanel(install,{onCopy,update=false}={}){
  if(!install)return info('安装程序不可用。请重新加载编辑器后重试，或连接正在运行的伴侣服务。')
  const {command,terminal,size}=install
  const instructions=installInstructions(install,location.origin)
  const ai=button('复制 AI 说明',()=>copy(true),'Copy','secondary')
  const shell=button(update?'复制更新命令':'复制 '+terminal+' 命令',()=>copy(false),'Copy','secondary')
  const guide=attr(info(''),{role:'status','aria-atomic':'true'})
  const field=attr(h('textarea','companion-command'),{readonly:'','aria-label':'安装命令',spellcheck:'false'})
  field.value=command
  field.onclick=()=>field.select()
  const summary=h('summary','','显示命令')
  const preview=h('details','companion-preview',summary,field)
  const files=Math.ceil(editorFileSize().total/1e6)
  const meta=div('companion-size',
    span('',(size/1e6).toFixed(1)+' MB 安装程序 + 批准后最多 '+files+' MB 编辑器文件'),
    span('','如有需要，Node.js 和 Python 工具将单独下载。'))
  const panel=div('companion-install',div('companion-build',!update&&ai,shell),guide,
    div('companion-details',update?span('',(size/1e6).toFixed(1)+' MB 安装程序 · 保留现有扩展包'):meta,preview))
  let attempt=0
  async function copy(forAI){
    const current=++attempt
    const value=forAI?instructions:command
    const tip=forAI?'请粘贴到可在这台电脑上运行命令的 AI 助手中。':
      '请粘贴到 '+terminal+' 中并按回车，然后保持窗口打开。'
    let copied=false
    try{
      await navigator.clipboard.writeText(value)
      copied=true
    }catch{} // Keep the requested text available for manual copying.
    if(current!==attempt||!panel.isConnected||panel.hidden)return
    field.value=value
    field.setAttribute('aria-label',forAI?'AI 说明':'安装命令')
    summary.textContent=forAI?'显示 AI 说明':'显示命令'
    for(const btn of [ai,shell]){
      const selected=copied&&btn===(forAI?ai:shell)
      btn.firstElementChild.replaceWith(icon(selected?'Check':'Copy'))
      btn.classList.toggle('copied',selected)
    }
    if(copied){
      guide.replaceChildren(h('strong','','已复制'),'。'+tip)
    }else{
      guide.textContent='剪贴板被阻止。请复制已选中的文本。'+tip
      preview.open=true
      field.focus()
      field.select()
      field.scrollTop=0
      field.scrollIntoView({block:'nearest'})
    }
    onCopy?.()
  }
  return panel
}

let serial=0
export function showCompanion({feature,platform,install,connect,watch,signal,remember,returning=false,setRemember,startup=false,access}){
  if(signal?.aborted)return Promise.resolve(false)
  return new Promise(resolve=>{
    let stop,done=false,busy=false,copied=false,showInstall=false,status={},failure='',instructions=''
    const title='Humanoit 伴侣服务'
    const id='companion-intro-'+(++serial)
    const dialog=attr(h('dialog','window companion-window'),{'aria-label':title,'aria-describedby':id})
    const header=div('modal-top',h('h2','',icon('Monitor'),title),!startup&&tool('X','关闭对话框',cancel))
    const notice=accessNotice(access,signal)
    notice.id=id+'-access'
    const heading=h('h3',startup?'companion-required':'')
    const description=info('')
    const intro=attr(div('companion-intro',heading,description),{id})
    const restartText=install?'Humanoit 无法连接伴侣服务。请使用下方任一方式启动你已安装的副本。':
      'Humanoit 无法连接伴侣服务。请使用你原来终端窗口中的重启命令。'
    const builds=commandPanel(install,{onCopy(){
      copied=true
      failure=''
      render()
    }})
    const state=h('h3')
    const detail=info('')
    const help=info('')
    const current=attr(div('companion-status',state,detail,help),{role:'status','aria-atomic':'true'})
    const reinstall=button('显示安装选项',()=>{
      showInstall=!showInstall
      render()
    },'','link companion-reinstall')
    const preference=setRemember&&toggle('记住此连接',remember,async value=>{
      preference.querySelector('input').checked=await setRemember(value)
      render()
    })
    const duration=info('')
    const reconnect=preference&&div('companion-reconnect',preference,duration)
    const action=button('连接',authorize,'Link2','primary')
    const footer=div('modal-bottom',reconnect,!startup&&button('取消',cancel,'','secondary'),action)
    const main=div('modal-main',notice,intro,builds,current,reinstall)
    dialog.append(header,main,footer)

    function finish(success){
      if(done)return
      done=true
      signal?.removeEventListener('abort',cancel)
      stop?.()
      dialog.close()
      dialog.remove()
      resolve(success)
    }
    function cancel(){finish(false)}
    function render(){
      const needsAccess=access.needed
      dialog.setAttribute('aria-describedby',needsAccess?notice.id:id)
      footer.hidden=needsAccess&&startup
      action.hidden=needsAccess
      intro.hidden=needsAccess
      const missing=status.connected&&!status.available
      const running=status.running||status.connected
      if(running&&!status.connected)returning=false
      const recovery=returning&&!running
      const titleText=startup?
        (recovery?'请再次启动伴侣服务以打开编辑器。':'打开编辑器需要伴侣服务。'):
        (recovery?'请再次启动伴侣服务':feature.title||'')
      const resume=returning==='saved'?' 编辑器将自动重新连接。':' 如有提示，请点击“连接”。'
      const introText=recovery?restartText+resume:feature.description
      if(heading.textContent!==titleText)heading.textContent=titleText
      heading.hidden=!titleText
      if(description.textContent!==introText)description.textContent=introText
      if(reconnect){
        reconnect.hidden=needsAccess||recovery
        const input=preference.querySelector('input')
        input.disabled=busy
        const hint=!input.checked?'仅对本次会话有效。':status.supportsRemember===false?'请更新以便在重启后自动连接。':'直到你断开连接。'
        if(duration.textContent!==hint)duration.textContent=hint
      }
      builds.classList.toggle('recovering',recovery)
      // Cloth setup restarts Companion. Keep the instructions visible during the restart.
      if(missing)instructions=setup(feature.key,platform)
      const focusConnect=builds.contains(document.activeElement)
      const canExpand=needsAccess||running&&!status.connected
      if(!canExpand)showInstall=false
      builds.hidden=!!((running||needsAccess)&&!showInstall||instructions)
      reinstall.hidden=!install||!canExpand||busy||!!instructions
      reinstall.setAttribute('aria-expanded',String(showInstall))
      const toggleLabel=showInstall?'隐藏安装选项':'显示安装选项'
      if(reinstall.lastElementChild.textContent!==toggleLabel)reinstall.lastElementChild.textContent=toggleLabel
      if(builds.hidden&&focusConnect)action.focus()
      action.className=running?'primary':'secondary'
      action.setAttribute('aria-disabled',String(busy))
      const buttonText=busy?'正在连接…':missing||recovery?'重新检查':'连接'
      if(action.lastElementChild.textContent!==buttonText)action.lastElementChild.textContent=buttonText
      current.classList.toggle('issue',!!(failure||missing))
      current.classList.toggle('ready',!!running&&!busy)
      let label=copied?'正在等待连接…':''
      let text=''
      if(running){
        label='伴侣服务正在运行'
        text='请点击“连接”，检查编辑器地址，然后选择允许连接。'
      }
      if(showInstall)text='如需更新，请在其终端中按 Ctrl+C 停止伴侣服务，然后运行新命令。'
      if(instructions&&!running){
        label='完成设置后重新连接'
        text='请再次启动伴侣服务。如有提示，请点击“连接”。'
      }
      if(missing){
        label='已连接 · 需要设置'
        text=status.reason||'请检查伴侣服务中的设置后重试。'
      }
      if(failure){
        label='无法连接'
        text=failure
      }
      if(busy){
        label='正在连接伴侣服务…'
        text='如有提示，请批准连接。首次检查最多可能需要一分钟。'
      }
      // Polls that repeat the same state should stay quiet for screen readers.
      current.hidden=needsAccess||!label
      if(state.textContent!==label)state.textContent=label
      if(detail.textContent!==text)detail.textContent=text
      const guide=busy||running&&!missing?'':instructions
      if(help.textContent!==guide)help.textContent=guide
    }
    function observe(next){
      if(done||!dialog.open||access.needed)return
      if(next.connected&&next.available)return finish(true)
      if(busy)return
      if(next.connected||next.running&&!status.running)failure=''
      status=next
      render()
    }
    async function authorize(){
      if(done||busy||access.needed)return
      busy=true
      failure=''
      render()
      try{
        // Keep the popup in the click's user activation.
        const next=await connect()
        if(done)return
        status=next
        if(next.connected&&next.available)return finish(true)
        if(!next.connected)failure=next.reason||'请启动伴侣服务后重试。'
      }catch(error){
        failure=error?.message||'请启动伴侣服务后重试。'
      }finally{
        busy=false
        if(!done)render()
      }
    }
    // Without Companion there is no character to display at startup.
    // Later feature and recovery prompts can return to an open workspace.
    dialog.oncancel=e=>{e.preventDefault();if(!startup)cancel()}
    dialog.onclose=cancel
    dialog.onkeydown=e=>e.stopPropagation()
    dialog.onclick=e=>{
      if(startup||e.target!==dialog)return
      const box=dialog.getBoundingClientRect()
      if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom)cancel()
    }
    signal?.addEventListener('abort',cancel,{once:true})
    access.watch(()=>{
      status={}
      failure=''
      showInstall=false
      render()
      main.scrollTop=0
      if(access.needed)notice.querySelector('button').focus({preventScroll:true})
      else action.focus({preventScroll:true})
    },signal)
    render()
    document.body.append(dialog)
    dialog.showModal()
    const first=access.needed?notice.querySelector('button'):builds.querySelector('button')||action
    first.focus({preventScroll:true})
    stop=watch(observe)
    if(done)stop?.()
  })
}

// Existing installations without the update endpoint can still use the
// library protocol. Let the user finish an active job before restarting.
export function showUpdate(install,reason){
  return new Promise(resolve=>{
    const title='更新 Humanoit 伴侣服务'
    const dialog=attr(h('dialog','window companion-window'),{'aria-label':title})
    dialog.append(div('modal-top',h('h2','',icon('Monitor'),title)),
      div('modal-main',info(reason),
        info('请等待正在运行的任务完成。在运行伴侣服务的终端中按 Ctrl+C，然后在 '+install.terminal+' 中运行更新命令。你的项目和已下载的扩展包会保留在这台电脑上。'),
        commandPanel(install,{update:true}),
        info('请保持新终端窗口打开，并选择“重新检查”。如有提示，请重新连接。')),
      div('modal-bottom',button('暂时继续',()=>dialog.close(),'','secondary'),
        button('重新检查',()=>dialog.close('retry'),'RefreshCw','primary')))
    dialog.onclose=()=>{
      dialog.remove()
      resolve(dialog.returnValue==='retry')
    }
    document.body.append(dialog)
    dialog.showModal()
  })
}
