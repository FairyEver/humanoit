import {attr,button,div,h,icon,info,span} from '../ui.js'
import {integrationPages} from '../api-keys.js'
import {settingsSession} from './session.js'
import {settingsPages} from './pages.js'
import './settings.css'

export function settingsDialog(ctx,start='editor'){
  const dock=ctx.inspector.selection?.undockSettings?.()
  const session=settingsSession(ctx)
  if(dock)for(const [key,value] of Object.entries(dock.changes))session.change(key,value)
  const integrations=integrationPages(changed)
  const groups=settingsPages(ctx,session,integrations,changed)
  const pages=groups.flatMap(g=>g.pages)
  const {dialog,main,close}=ctx.modal('设置',{cls:'settings-window',
    onDismiss(){integrations.clear();session.cancel();dock?.restore()}})
  dialog.addEventListener('close',()=>pages.forEach(page=>page.dispose?.()),{once:true})
  const dismiss=dialog.querySelector('.modal-top button')
  dialog.querySelector('h2').prepend(icon('Settings'))
  const search=attr(h('input'),{type:'search',placeholder:'搜索设置','aria-label':'搜索设置',autocomplete:'off',spellcheck:false})
  const tree=attr(h('nav','settings-tree'),{'aria-label':'设置分类'})
  const rail=div('settings-rail',div('search',icon('Search'),search),tree)
  const content=div('settings-content')
  const empty=div('settings-empty',icon('Search'),h('h3','','没有匹配的设置'),
    button('清除搜索',()=>{resetSearch();search.focus()},'','secondary'))
  const message=attr(span('settings-message'),{role:'status'})
  const save=button('保存',submit,'Save','primary')
  const cancel=button('取消',close,'','secondary')
  const footer=div('settings-footer',message,cancel,save)
  let selected=pages.find(p=>p.id===start)||pages[0],busy=false
  for(const group of groups){
    const list=div('settings-list')
    const head=button(group.title,()=>{
      group.collapsed=!list.hidden
      expand(group,!group.collapsed)
    },group.icon,'settings-group')
    head.append(icon('ChevronDown'))
    group.head=head
    group.list=list
    tree.append(head,list)
    for(const page of group.pages){
      page.group=group
      page.control=button(page.title,()=>show(page),'','settings-item')
      list.append(page.control)
      page.index=[group.title,page.title,page.aliases,page.content.textContent,
        ...Array.from(page.content.querySelectorAll('[aria-label]'),el=>el.getAttribute('aria-label'))].join(' ').toLowerCase()
      const scope=page.scope||(page.project?'当前项目':page.account?'本地账户':'此浏览器')
      const note=page.project?'保存项目以将这些更改写入项目文件。':
        page.account?'已保存在此电脑的本地账户中，密钥不会写入项目文件。':null
      page.panel=attr(h('section','settings-page',
        div('settings-heading',h('h2','',page.title),span('settings-scope',icon(page.project?'Folder':page.account?'LockKeyhole':'Monitor'),scope)),
        note&&info(note),page.content),{'aria-label':page.title})
      content.append(page.panel)
    }
  }
  content.append(empty)
  main.append(rail,content,footer)
  function expand(group,open){
    group.head.setAttribute('aria-expanded',String(open))
    group.list.hidden=!open
  }
  function show(target){
    empty.hidden=!!target
    for(const page of pages){
      const active=page===target
      page.panel.hidden=!active
      if(active)page.control.setAttribute('aria-current','page')
      else page.control.removeAttribute('aria-current')
    }
    if(!target)return
    selected=target
    expand(target.group,true)
    target.control.scrollIntoView({block:'nearest'})
    target.load?.()
  }
  function filter(){
    const words=search.value.trim().toLowerCase().split(/\s+/)
    for(const group of groups){
      for(const page of group.pages)page.control.hidden=!words.every(w=>page.index.includes(w))
      group.head.hidden=group.pages.every(p=>p.control.hidden)
      expand(group,!group.head.hidden&&(!!search.value||!group.collapsed))
    }
    show(selected.control.hidden?pages.find(p=>!p.control.hidden):selected)
  }
  function resetSearch(){search.value='';filter()}
  search.oninput=filter
  search.onkeydown=e=>{
    if(e.key==='Escape'&&search.value){e.preventDefault();resetSearch()}
    if(e.key==='Enter'||e.key==='ArrowDown'){
      e.preventDefault()
      if(!empty.hidden)return
      if(e.key==='ArrowDown')selected.control.focus()
      else selected.panel.querySelector('button:not(:disabled),input:not(:disabled),select')?.focus()
    }
  }
  tree.onkeydown=e=>{
    if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return
    e.preventDefault()
    const items=[...tree.querySelectorAll('button')].filter(b=>!b.closest('[hidden]'))
    const i=items.indexOf(e.target)+(e.key==='ArrowDown'?1:-1)
    items[e.key==='Home'?0:e.key==='End'?items.length-1:(i+items.length)%items.length].focus()
  }
  function changed(){
    let dirty=false
    for(const page of pages){
      const edited=page.dirty?.()??page.fields.some(session.dirty)
      page.control.classList.toggle('edited',edited)
      dirty||=edited
    }
    save.disabled=busy||!dirty
    message.classList.remove('error')
    message.textContent=dirty?'有未保存的更改':''
  }
  function error(text){
    message.classList.add('error')
    message.textContent=text
  }
  function saving(value){
    busy=value
    dialog.setAttribute('aria-busy',String(value))
    rail.inert=content.inert=cancel.disabled=dismiss.disabled=save.disabled=value
    if(value)message.textContent='正在保存…'
    else changed()
  }
  async function submit(){
    if(busy)return
    // Commit numeric edits before checking dirty state, also for Cmd/Ctrl+S.
    if(document.activeElement?.matches('input'))document.activeElement.blur()
    changed()
    if(save.disabled)return
    const invalid=integrations.pages.find(p=>p.invalid())
    if(invalid){
      resetSearch()
      show(invalid)
      invalid.input.focus()
      return error('请检查 API 密钥是否包含空格或无效字符。')
    }
    saving(true)
    try{
      await session.save(integrations.pages.some(p=>p.dirty())?integrations.save:null)
      dock?.restore()
      dialog.dispatchEvent(new Event('settings-saved'))
      dialog.close()
    }catch(e){
      saving(false)
      error(e.message.startsWith('无法保存集成设置')?e.message:'无法保存设置，请检查浏览器存储后重试。')
    }
  }
  dialog.addEventListener('cancel',e=>{e.preventDefault();if(!busy)close()})
  dialog.onkeydown=e=>{
    e.stopPropagation()
    if((e.metaKey||e.ctrlKey)&&['s','f'].includes(e.key.toLowerCase())){
      e.preventDefault()
      if(e.key.toLowerCase()==='s')submit()
      else{search.focus();search.select()}
    }
  }
  content.oninput=e=>{
    if(e.target.closest('.camera-box'))save.disabled=false
  }
  for(const p of integrations.pages)p.content.onkeydown=e=>{if(e.key==='Enter'&&e.target.type==='password'){e.preventDefault();submit()}}
  filter()
  changed()
  search.focus({preventScroll:true})
  return dialog
}
