import {libraryItems} from '../../services/content-catalog.mjs'
import {characterBase,characterPackages,characterInstallSize,missingCharacter,requiredKeys,sourceManifest} from '../../services/character-catalog.mjs'
import {managed,modelRoute} from '../../services/package-catalog.mjs'
import {currentCompanion,ensureCompanion,localFetch} from '../platform/companion.js'
import {attr,button,div,h,icon,info,span} from './ui.js'
import {editorFileSize} from './editor-file-size.js'
import {libraryStatus} from '../platform/content.js'
import {CompanionUpdateRequired,packageSize,transferPackage,terms} from './package-install.js'
import './editor.css'
import './packages.css'

const link=(label,href)=>attr(h('a','',label),{href,target:'_blank',rel:'noopener noreferrer'})
const character=Object.values(characterPackages)
const extras=Object.entries(managed).map(([id,item])=>({...item,id,route:modelRoute(id)}))

// The catalog orders the body before anything that needs its mesh. Never ask
// people to construct a valid combination of dependencies themselves.
let active
export function characterSetup(options={}){
  return active??=openSetup(options).finally(()=>{active=null})
}
async function openSetup({referenceOnly=false,startup=false}){
  if(!await ensureCompanion('packages'))return
  const dialog=attr(h('dialog','window package-window character-setup'),{'aria-label':'编辑器文件'})
  const lifetime=new AbortController()
  const progress=attr(h('progress'),{max:1,value:0,'aria-label':'下载进度'})
  const title=h('h3','','正在检查已安装的文件…')
  const status=attr(info(''),{role:'status'})
  const list=h('ul','character-options')
  const install=button('下载',run,'Download','primary')
  const cancel=button('关闭',close,'','secondary')
  const recheck=button('重新检查',()=>check(true),'RefreshCw','secondary')
  const notice=div('character-terms')
  let task,ready=false,coreReady=false,installed=false,queue=[],verified=[]
  progress.hidden=install.hidden=recheck.hidden=true
  dialog.append(div('modal-top',h('h2','',icon('Download'),'编辑器文件')),
    div('modal-main',title,list,notice,progress,status),div('modal-bottom',recheck,cancel,install))
  const done=new Promise(resolve=>{
    dialog.onclose=()=>{lifetime.abort();task?.abort();dialog.remove();resolve({ready,coreReady,installed,verified})}
  })
  dialog.oncancel=e=>{e.preventDefault();close()}
  dialog.onkeydown=e=>e.stopPropagation()
  document.body.append(dialog)
  dialog.showModal()
  await check()
  return done

  function close(){
    if(!task)return dialog.close()
    task.abort()
    cancel.disabled=true
    status.textContent='正在取消…'
  }
  function render({present,installed:models},missing){
    const groups=referenceOnly?[]:character.filter(item=>item.outputs.some(key=>!present.includes(key)))
    verified=models
    const addons=extras.filter(item=>!(referenceOnly&&item.key)&&!models.includes(item.id))
    addons.push(...missing)
    queue=[...groups,...addons]
    coreReady=referenceOnly||!missingCharacter(present).length
    ready=coreReady&&!queue.length
    if(startup&&coreReady&&!ready)cancel.lastElementChild.textContent='打开编辑器'
    const service=currentCompanion()?.services?.packages
    const tools=!service||service.tools===true
    const {total,needsPython}=editorFileSize(groups,addons)
    title.textContent=ready?'所有文件已验证':total?
      '最多 '+packageSize(total)+' 的编辑器文件':'准备此电脑上的文件'
    // A DNA archive can feed multiple converters. Count it once.
    let counted=0
    list.replaceChildren(...queue.map((item,index)=>{
      const cumulative=item.sources?characterInstallSize(groups.slice(0,index+1)):counted+item.bytes
      const bytes=cumulative-counted
      counted=cumulative
      return h('li','character-row',span('',item.title),span('hint',bytes?packageSize(bytes):'本地构建'))
    }))
    recheck.hidden=true
    notice.replaceChildren()
    if(queue.length){
      if(startup&&coreReady)notice.append(h('p','hint','编辑器已就绪。你可以稍后在“设置 → 集成 → 扩展包”中完成这些可选下载。'))
      if(needsPython)notice.append(h('p','hint',tools?
        '缺失的 Python 工具将单独下载。':'请更新伴侣服务以自动配置 Python。'))
      const publishers=new Map(queue.map(item=>[item.publisher,item]))
      const sources=[...publishers.values()].map(item=>terms({...item,license:item.publisher}))
      notice.append(h('p','hint','选择“下载”即表示你同意以下各方的条款：',
        sources.flatMap((source,i)=>i?[' · ',source]:[source]),'。'))
      if(groups.length)notice.append(h('p','hint',link('扩展包来源',sourceManifest)))
    }
    install.hidden=!queue.length
    install.disabled=false
  }
  async function showUpdate(message){
    title.textContent='需要更新伴侣服务'
    list.replaceChildren()
    install.hidden=true
    recheck.hidden=false
    recheck.disabled=true
    notice.replaceChildren(info(message+' 你的项目和已下载的文件会保留在这台电脑上。'))
    status.textContent='正在检查安装程序…'
    try{
      const [{commandPanel},{install:installer}]=await Promise.all([
        import('./companion-dialog.js'),currentCompanion().installer()
      ])
      if(lifetime.signal.aborted)return
      if(!installer)throw Error()
      notice.append(info('请在运行伴侣服务的终端中按 Ctrl+C，然后在 '+installer.terminal+' 中运行更新命令，再选择“重新检查”。'),
        commandPanel(installer,{update:true}))
      status.textContent=''
      notice.querySelector('button').focus()
    }catch{
      status.textContent='无法加载更新命令。请保存工作并重新加载编辑器后重试。'
    }finally{recheck.disabled=false}
  }
  async function check(reconnect=false){
    if(task)return
    coreReady=ready=false
    cancel.lastElementChild.textContent='关闭'
    recheck.disabled=install.disabled=true
    try{
      if(reconnect){
        // A restart can invalidate a temporary grant even while cached as connected.
        await currentCompanion()?.checkNative(lifetime.signal,['packages'])
        if(!await ensureCompanion('packages',{signal:lifetime.signal}))throw Error('请重新连接伴侣服务后重试。')
      }
      const result=await localFetch('packages',characterBase,{cache:'no-store',signal:lifetime.signal},{interactive:false})
      if(!result.ok||!result.headers.get('content-type')?.includes('application/json'))throw Error('请更新本地服务以准备编辑器文件。')
      const data=await result.json()
      if(!Array.isArray(data.installed)||!Array.isArray(data.present))throw Error('请更新伴侣服务以准备编辑器文件。')
      const missing=[]
      let warning=''
      if(!referenceOnly)for(const item of libraryItems){
        if(!item.starter)continue
        try{
          const state=await libraryStatus(item,lifetime.signal)
          if(state==='missing')missing.push(item)
          if(state==='upgrade')warning='请更新伴侣服务以获取可选的 Humanoit 下载内容。'
          if(state==='offline')warning='请重新连接伴侣服务以检查可选下载内容。'
        }catch{warning='无法检查可选内容。请在“扩展包”中重试。'}
      }
      if(lifetime.signal.aborted)return
      render(data,missing)
      status.textContent=warning
      return true
    }catch(error){
      if(lifetime.signal.aborted)return
      title.textContent='无法检查本地安装'
      status.textContent=error.message
      recheck.hidden=false
    }finally{recheck.disabled=false}
  }
  async function run(){
    if(task||install.disabled||!queue.length)return
    task=new AbortController()
    recheck.disabled=install.disabled=true
    cancel.lastElementChild.textContent='取消'
    progress.hidden=false
    progress.value=0
    let message='',update=false
    try{
      for(const [index,item] of queue.entries()){
        task.signal.throwIfAborted()
        const prefix=(index+1)+' / '+queue.length+' · '+item.title
        const row=list.children[index]
        row.classList.add('active')
        row.scrollIntoView({block:'nearest'})
        status.textContent=prefix
        let stage=''
        try{
          await transferPackage(item,item.route,task.signal,(bytes=0,label)=>{
            if(label)stage=label
            progress.value=(index+(item.bytes?Math.min(.95,bytes/item.bytes):0))/queue.length
            status.textContent=prefix+' · '+(bytes>0&&bytes<item.bytes?Math.floor(100*bytes/item.bytes)+'%':stage||'正在校验…')
          })
        }catch(error){
          // Only independent extras may fail without stopping the queue.
          // Recheck the store at the end before offering to open the editor.
          if(task.signal.aborted||item.outputs?.some(key=>requiredKeys.includes(key)))throw error
          message||=item.title+' · '+error.message
          row.classList.remove('active')
          row.lastElementChild.textContent='失败'
          continue
        }
        installed=true
        row.classList.remove('active')
        row.lastElementChild.textContent='已验证'
        progress.value=(index+1)/queue.length
      }
      status.textContent='正在校验所有文件…'
    }catch(error){
      update=!task.signal.aborted&&error instanceof CompanionUpdateRequired
      message=task.signal.aborted?'已取消。请再次下载以继续。':error.message
    }finally{
      task=null
      progress.hidden=true
      cancel.disabled=false
      cancel.lastElementChild.textContent='关闭'
      if(update)await showUpdate(message)
      else if(await check()){
        status.textContent=ready?'':message||'仍有部分文件需要准备。'
        if(ready)dialog.close()
      }
    }
  }
}
