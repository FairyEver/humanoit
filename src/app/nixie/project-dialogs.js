// Adapted from NixieFX src/editor/projects/ProjectWorkspace.tsx.
// Keep the launcher, project rows and forms native to Humanoit's dialog stack.
import {catalog,chooseFolder,projectStore} from '../project-catalog.js'
import {h,span,div,icon,tool,button,attr,readFile} from '../ui.js'
import {versionLabel} from './brand.js'
import {showAbout} from '../about.js'
import './projects.css'

const colors=['#cc785c','#d8965a','#bf6a4a','#c9a263','#a8794e','#8aa86b','#d2855f','#b5654a']
function projectIcon({name,thumb}){
  const words=name.trim().split(/[^\p{L}\p{N}]+/u).filter(Boolean)
  const initials=(words.length>1?words[0][0]+words[1][0]:name.slice(0,2)).toUpperCase()
  const seed=Array.from(name).reduce((total,char)=>total+char.charCodeAt(0),0)
  const face=attr(span('pg-welcome-project-icon',initials),{'aria-hidden':true})
  face.style.setProperty('--pg-project-accent',colors[seed%colors.length])
  if(thumb){
    const img=attr(h('img'),{alt:'',loading:'lazy'})
    img.onerror=()=>face.textContent=initials
    img.src=thumb
    face.replaceChildren(img)
  }
  return face
}
export function projectModal(name,ic){
  const dialog=attr(h('dialog','pg-project-modal'),{'aria-label':name})
  const close=()=>dialog.close()
  dialog.append(div('pg-modal-head',span('pg-modal-title',span('pg-modal-title-icon',icon(ic)),name),
    tool('X','关闭对话框',close,'pg-modal-close')))
  document.body.append(dialog)
  dialog.onclose=()=>dialog.remove()
  return dialog
}

// The same folder choice applies to opening and saving. Directory imports
// below keep their own read-only picker and never become a save target.
function folderControls(dialog,error,onChange){
  if(!projectStore.choose)return null
  const panel=div('pg-project-folder')
  const location=span('pg-project-location')
  const allow=button('允许访问',()=>run(projectStore.authorize),'','pg-btn')
  const choose=button('',()=>run(projectStore.choose),'FolderOpen','pg-btn')
  const label=span('')
  choose.append(label)
  panel.append(location,allow,choose)
  async function run(action){
    panel.inert=true
    error.textContent=''
    try{await action()}
    catch(e){if(e.name!=='AbortError')error.textContent=e.message}
    finally{panel.inert=false}
  }
  function update(){
    const {projectsName:name,connected,sessionOnly}=projectStore
    location.textContent=name||'未选择项目文件夹'
    location.title=location.textContent
    if(sessionOnly)location.append(h('small','','文件夹访问权限仅在当前标签页有效。'))
    else if(name&&!connected)location.append(h('small','','需要访问权限'))
    allow.hidden=!name||connected
    label.textContent=name?'更改项目文件夹':'选择项目文件夹'
  }
  const sync=()=>{update();onChange()}
  window.addEventListener('humanoit-projects-changed',sync)
  dialog.addEventListener('close',()=>window.removeEventListener('humanoit-projects-changed',sync))
  update()
  return panel
}

export function unsavedChanges(name){
  const dialog=projectModal('未保存的更改','TriangleAlert')
  const action=(label,value,cls='')=>button(label,()=>dialog.close(value),'','pg-btn '+cls)
  dialog.append(div('pg-project-form',h('p','pg-project-hint','继续前是否保存“'+name+'”的更改？'),
    div('pg-project-form-actions',action('取消',''),action('不保存','discard'),action('保存','save','primary'))))
  return new Promise(resolve=>{
    dialog.addEventListener('close',()=>resolve(dialog.returnValue))
    dialog.showModal()
  })
}

export function saveAs(name,submit,message=''){
  const dialog=projectModal('项目另存为','Save')
  const form=attr(h('form','pg-project-form'),{autocomplete:'off'})
  const field=attr(h('input','pg-field-input'),{type:'text','aria-label':'文件名',maxlength:80,required:true,spellcheck:false})
  const error=attr(div('pg-project-error',message),{role:'alert'})
  const path=h('p','pg-project-hint')
  const save=button('保存',null,'Save','pg-btn primary')
  const cancel=button('取消',()=>dialog.close(),'','pg-btn')
  save.type='submit'
  field.value=name
  const basename=()=>field.value.trim().replace(/\.humanoit$/i,'').trim()
  field.oninput=()=>{
    const filename=basename()
    path.textContent=projectStore.folder?projectStore.folder+(filename||'未命名')+'.humanoit':'选择此项目的保存位置。'
    save.disabled=!filename||projectStore.connected===false
  }
  field.oninput()
  const folder=folderControls(dialog,error,field.oninput)
  if(folder)form.append(folder)
  form.append(h('label','pg-project-field',span('','文件名'),field),path,error,div('pg-project-form-actions',cancel,save))
  dialog.append(form)
  form.onsubmit=async event=>{
    event.preventDefault()
    if(save.disabled)return
    form.inert=true;save.disabled=true
    dialog.querySelector('.pg-modal-close').disabled=true
    error.textContent=''
    try{
      await submit(basename())
      dialog.close('saved')
    }catch(e){
      error.textContent=e.message
      form.inert=false;field.oninput()
      dialog.querySelector('.pg-modal-close').disabled=false
      field.focus()
    }
  }
  dialog.oncancel=e=>{if(form.inert)e.preventDefault()}
  return new Promise(resolve=>{
    dialog.addEventListener('close',()=>resolve(dialog.returnValue==='saved'))
    dialog.showModal()
    field.select()
  })
}

export function launcher({closed=false,open}){
  const create=()=>open({fresh:true})
  async function importFile(){
    const external=await readFile('.humanoit,.ultrahuman,.forma,.zip,.json')
    return external&&open({external})
  }
  const dialog=attr(h('dialog','pg-project-launcher'),{'aria-label':'项目启动器'})
  const title=span('pg-welcome-main-title')
  const body=div('pg-welcome-main-body')
  const input=attr(h('input'),{type:'text',autocomplete:'off',placeholder:'搜索项目…','aria-label':'搜索项目'})
  const clear=tool('X','清除搜索',()=>{input.value='';render();input.focus()},'pg-welcome-clear')
  const search=h('label','pg-welcome-search',icon('Search'),input,clear)
  let source='recent',projects=[],request=0
  const error=attr(div('pg-project-error'),{role:'alert'})
  const status=span('','本地工作区')
  const panel=div('pg-welcome-panel')
  const close=()=>{if(!closed&&!panel.inert)dialog.close()}
  async function run(action){
    if(panel.inert)return
    panel.inert=true
    error.textContent=''
    const previous=status.textContent
    status.textContent='正在打开…'
    try{
      if(await action())dialog.close()
    }catch(e){error.textContent=e.message}
    finally{
      status.textContent=previous
      panel.inert=false
    }
  }
  function start(label,description,ic,action,accent=false){
    const arrow=icon('ChevronRight')
    arrow.classList.add('pg-welcome-start-chevron')
    const el=attr(h('button','pg-welcome-start-btn',span('pg-welcome-start-icon'+(accent?' accent':''),icon(ic)),
      span('pg-welcome-start-copy',span('pg-welcome-start-title',label),span('pg-welcome-start-desc',description)),arrow),{'aria-label':label})
    el.onclick=action
    return el
  }
  const importLabel=projectStore.choose?'导入文件夹':'打开文件夹'
  const views={
    recent:['最近的项目','Clock'],
    templates:['浏览模板','Image'],
    browser:['浏览器存档','Library'],
    folder:[importLabel,'FolderOpen']
  }
  const wizard=start('打开新建角色向导','从参考图创建角色','Waypoints',()=>run(()=>open({fresh:true,wizard:true})))
  wizard.classList.add('pg-open-wizard')
  const recent=start('最近的项目','本地文件和浏览器存档','Clock',()=>refresh('recent'))
  const templates=start('浏览模板','从角色模板开始','Image',()=>refresh('templates'))
  const directory=start(importLabel,'从其他文件夹打开副本','FolderOpen',()=>refresh('folder'))
  const library=button('浏览器存档',()=>refresh('browser'),'Library','link')
  const actions={recent,templates,browser:library,folder:directory}
  const aside=h('aside','pg-welcome-aside',
    div('pg-welcome-brand',attr(h('img'),{src:'./humanoit.png',alt:'',width:44,height:44}),
      span('pg-welcome-brand-text',span('pg-welcome-brand-name','Humanoit',versionLabel()),span('pg-welcome-brand-sub','角色编辑器'))),
    /* About Humanoit */ button('关于 Humanoit',showAbout,'Info','link about-link'),
    div('pg-welcome-start',span('pg-welcome-section-label','开始'),
      start('新建项目','从全新角色开始','FilePlus2',()=>run(create),true),
      wizard,directory,templates,recent),
    div('pg-welcome-more',button('导入文件',()=>run(importFile),'FileUp','link'),library),
    div('pg-welcome-foot',span('pg-welcome-foot-dot'),status))
  const folder=folderControls(dialog,error,()=>{
    // A folder change invalidates every displayed file before the next
    // listing has finished, including same-named projects in another folder.
    projects=[]
    body.replaceChildren()
    refresh('recent')
  })
  panel.append(aside,div('pg-welcome-main',div('pg-welcome-main-head',title,search,
    tool('RefreshCw','刷新项目',()=>refresh(source)),!closed&&tool('X','关闭对话框',close)),folder,error,body))
  dialog.append(panel)
  document.body.append(dialog)
  dialog.oncancel=e=>{if(closed||panel.inert)e.preventDefault()}
  dialog.onclose=()=>dialog.remove()
  dialog.onclick=e=>{if(e.target===dialog)close()}
  function render(){
    const query=input.value.trim().toLowerCase()
    clear.hidden=!input.value
    const list=h('ul','pg-welcome-project-list')
    let selected
    for(const row of projects){
      const path=row.path
      if(!row.name.toLowerCase().includes(query)&&!path.toLowerCase().includes(query))continue
      const time=row.updated&&new Date(row.updated).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})
      const entry=attr(h('button','pg-welcome-project-row',projectIcon(row),
        span('pg-welcome-project-copy',span('pg-welcome-project-name',row.name),span('pg-welcome-project-path',path)),
        span('pg-welcome-project-open','打开',icon('ChevronRight'))),{title:time?path+' · '+time:path})
      entry.onclick=()=>run(()=>open(row))
      const select=()=>{selected?.classList.remove('selected');selected=entry;entry.classList.add('selected')}
      entry.onmouseenter=entry.onfocus=select
      if(!selected)select()
      list.append(h('li','',entry))
    }
    if(!projects.length)body.replaceChildren(div('pg-welcome-empty',span('pg-welcome-empty-icon',icon('FolderOpen')),
      span('pg-welcome-empty-title',source==='browser'?'暂无浏览器存档':source==='folder'?'此文件夹中没有项目':'还没有项目'),
      span('pg-welcome-empty-desc',source==='folder'?'选择包含 .humanoit、.ultrahuman 或 .forma 文件的文件夹。':source==='browser'?'在编辑器中保存预设即可在此保留一份副本。':'创建一个项目或导入文件，然后保存到你的工作区。')))
    else if(!selected)body.replaceChildren(div('pg-welcome-nomatch',icon('Search'),'没有匹配的项目',
      button('清除搜索',()=>clear.click(),'','pg-btn')))
    else body.replaceChildren(list)
  }
  input.oninput=render
  input.onkeydown=e=>{
    const first=body.querySelector('.pg-welcome-project-row')
    if(e.key==='ArrowDown')first?.focus()
    if(e.key==='Enter')first?.click()
  }
  body.onkeydown=e=>{
    if(!['ArrowDown','ArrowUp'].includes(e.key))return
    e.preventDefault()
    const row=e.target.closest('li')
    const next=e.key==='ArrowDown'?row?.nextElementSibling:row?.previousElementSibling
    next?.firstElementChild.focus()
  }
  async function refresh(next){
    const ticket=++request
    error.textContent=''
    try{
      const rows=next==='folder'?await chooseFolder():await catalog(next)
      if(ticket!==request||!rows)return
      source=next
      projects=rows
      if(folder)folder.hidden=source!=='recent'
      for(const [key,action] of Object.entries(actions))action.setAttribute('aria-pressed',String(source===key))
      input.value='';input.disabled=!projects.length
      const [label,ic]=views[source]
      title.replaceChildren(icon(ic),label,span('pg-welcome-count',projects.length))
      status.textContent=source==='folder'?'外部项目以副本形式打开':'本地工作区'
      body.scrollTop=0
      render()
      if(!input.disabled&&!matchMedia('(pointer: coarse)').matches)input.focus()
    }catch(e){
      if(ticket===request&&e.name!=='AbortError')error.textContent=e.message
    }
  }
  dialog.showModal()
  refresh('recent')
}
