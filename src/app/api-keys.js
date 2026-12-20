import {web} from '../platform/host.js'
import {companionEnabled,ensureCompanion,localFetch} from '../platform/companion.js'
import {attr,button,div,h,info,span,toggle} from './ui.js'

async function request(changes){
  const response=await localFetch('keys','/api/humanoit/keys',{
    signal:AbortSignal.timeout(15000),
    method:changes?'POST':'GET',redirect:'error',cache:'no-store',mode:'same-origin',
    headers:{'X-Humanoit':'settings','Content-Type':'application/json'},
    body:changes?JSON.stringify(changes):undefined
  },{interactive:false})
  if(!response.ok||!response.headers.get('content-type')?.includes('application/json'))throw Error()
  const status=await response.json()
  if(typeof status.gemini!=='boolean'||typeof status.tripo!=='boolean')throw Error()
  return status
}

export async function getIntegrationStatus(){
  if(!web&&!['localhost','127.0.0.1','[::1]'].includes(location.hostname))return null
  if(!companionEnabled('keys'))return null
  return request()
}

// Each integration owns its masked key and permissions. The two pages share
// one lazy status read and one atomic patch to the local account.
export function integrationPages(changed){
  let loading=false,saved
  const lifetime=new AbortController()
  function provider(id,title,keyName,options,help){
    const input=attr(h('input'),{type:'password',id:'humanoit-'+id,autocomplete:'off',spellcheck:false,maxlength:1024})
    const label=attr(h('label','',keyName+' API 密钥'),{for:input.id})
    const status=span('key-status')
    const message=attr(info(''),{role:'status'})
    const retry=button('重试',()=>load(true),web?'Link2':'RefreshCw','secondary')
    let remove=false
    const removeButton=button('移除',()=>{remove=!remove;update();changed()},'','link')
    const enabled=toggle('启用 '+title,true,()=>{update();changed()},'provider-switch')
    const flags={[id+'Enabled']:enabled.querySelector('input')}
    const permissions=options.map(([key,name,description])=>{
      const control=toggle(name,true,changed)
      flags[key]=control.querySelector('input')
      return div('setting-check',control,info(description))
    })
    const content=div('settings-keys',div('provider-state',enabled,info(help)),
      div('key-field',div('split',label,status),div('split',input,removeButton)),
      div('provider-permissions',permissions),message,retry)
    input.oninput=()=>{update();changed()}
    function update(){
      const active=flags[id+'Enabled'].checked
      for(const [key,box] of Object.entries(flags))box.disabled=!saved||(!active&&key!==id+'Enabled')
      input.disabled=!saved||remove
      removeButton.hidden=!saved?.[id]
      removeButton.textContent=remove?'撤销':'移除'
      status.textContent=remove?'保存时移除':input.value.trim()?'保存时更新':saved?.[id]?'已保存':saved?'未设置':''
      input.placeholder=saved?.[id]?'粘贴以替换':'粘贴 API 密钥'
    }
    function show(text,canRetry=false){
      message.textContent=text
      retry.hidden=!canRetry
      retry.lastElementChild.textContent=companionEnabled('keys')?'重试':companionEnabled('connection')?'加载设置':'连接伴侣服务'
      if(saved)for(const [key,box] of Object.entries(flags))box.checked=saved[key]!==false
      update()
    }
    function patch(){
      const changes={}
      if(!saved)return changes
      if(remove)changes[id]=null
      else if(input.value.trim())changes[id]=input.value.trim()
      for(const [key,box] of Object.entries(flags))if(box.checked!==(saved[key]!==false))changes[key]=box.checked
      return changes
    }
    show('')
    return {id,title,content,load,fields:[],account:true,aliases:'api keys credentials tokens '+keyName,
      dirty:()=>Object.keys(patch()).length>0,patch,show,input,
      invalid:()=>!remove&&!/^[!-~]{0,1024}$/.test(input.value.trim())}
  }
  const pages=[
    provider('gemini','Nano Banana','Gemini',[
      ['geminiHair','发型设计','在发型工作室中生成发型概念和额外视图。'],
      ['geminiLips','唇部纹理','根据唇部纹理生成高度图。']
    ],'使用 Gemini 生成新建角色预览和图像。关闭后也会禁用 Vertex AI 请求。'),
    provider('tripo','Tripo','Tripo',[
      ['tripoSingle','单图任务','根据一张已批准的图像生成 3D 发型或新建角色扫描。'],
      ['tripoMulti','多视图任务','根据多个角度生成 3D 发型或新建角色扫描。']
    ],'关闭后将暂停任务检查。已提交的任务仍可能完成并产生费用。')
  ]
  // Search can select an integration page. Only the connect button may
  // open a pairing dialog, and no request timeout runs during installation.
  async function load(interactive=false){
    if(saved||loading)return
    const show=(...args)=>pages.forEach(p=>p.show(...args))
    if(!web&&!['localhost','127.0.0.1','[::1]'].includes(location.hostname)){
      show('请打开本地 Humanoit 编辑器以管理集成。')
      return
    }
    loading=true
    try{
      if(!companionEnabled('keys')&&(!interactive||!await ensureCompanion('keys',{signal:lifetime.signal}))){
        show(companionEnabled('connection')?'从 Humanoit 伴侣服务加载 API 密钥设置。':'连接 Humanoit 伴侣服务以在此电脑上管理 API 密钥。',true)
        return
      }
      show('正在检查集成设置…')
      saved=await request()
      show('')
    }catch{show(web?'无法读取设置。请检查 Humanoit 伴侣服务后重试。':'无法读取设置。请检查本地 Humanoit 服务器是否正在运行。',true)}
    finally{loading=false}
  }
  function clear(){
    lifetime.abort()
    for(const p of pages)p.input.value=''
  }
  async function save(){
    const changes=Object.assign({},...pages.map(p=>p.patch()))
    try{
      if(!await ensureCompanion('keys',{signal:lifetime.signal}))throw Error()
      await request(changes)
    }catch{throw Error(web?'无法保存集成设置。请检查 Humanoit 伴侣服务后重试。':'无法保存集成设置。请检查本地服务器后重试。')}
    clear()
    window.dispatchEvent(new Event('humanoit-keys-changed'))
  }
  return {pages,save,clear}
}
