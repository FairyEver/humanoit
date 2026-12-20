import {attr,button,div,h,icon,info,pressed,span,titleRow,toggle,tool} from './ui.js'
import {tSide} from '../i18n/zh-CN.js'
import './digit-library.css'

export function digitLibrary(ctx,part,{items,optional,capture,same,apply,thumbnail,list,save,rename,remove}){
  const side=ctx.side,feet=part==='foot',plural=feet?'双足':'双手',label=feet?'足部':'手部'
  const nailWord=feet?'趾甲':'指甲'
  const target=side==='both'?'双侧'+label:tSide(side)+label
  const poseKey=part+'PoseIncluded'
  const pose=()=>({pose:ctx[poseKey]??feet})
  const builtIn=[],custom=[]
  // Keep the existing foot library selectors while sharing the presentation.
  const cls=(suffix='')=>'digit-library'+suffix+' '+part+'-library'+suffix
  const grid=div(cls('-grid'))
  const own=div(cls('-grid')+' '+cls('-custom'))
  const search=attr(h('input'),{type:'search',placeholder:'查找预设','aria-label':'查找已保存的'+label+'预设'})
  const count=span(cls('-count'))
  const empty=info('没有匹配此名称的预设。')
  const saved=div('stack',div('split',count,search),own,empty)
  saved.hidden=true
  const problem=attr(info(''),{role:'alert'})
  const retry=button('重试',()=>reload(),'RefreshCw','link')
  const error=div('split',problem,retry)
  error.hidden=true
  function refresh(){
    if(ctx.pending)return
    for(const {item,pick} of [...builtIn,...custom]){
      pressed(pick,same(ctx.s,item.identity,side,pose()))
    }
  }
  function filter(){
    const text=search.value.trim().toLowerCase()
    let visible=0
    for(const {card,item} of custom){
      card.hidden=!item.name.toLowerCase().includes(text)
      if(!card.hidden)visible++
    }
    empty.hidden=visible>0
    own.hidden=!visible
    own.scrollTop=0
  }
  search.oninput=filter

  // Library writes outlive the current panel. A late read must not put a
  // deleted entry back, or clear the list after a successful save.
  let revision=0
  async function reload(){
    const version=++revision
    error.hidden=true
    try{
      const entries=await list()
      if(!grid.isConnected||version!==revision)return
      custom.length=0
      own.replaceChildren(...entries.map(item=>tile(item,true)))
      saved.hidden=!entries.length
      count.textContent='我的预设 · '+entries.length
      search.hidden=entries.length<=6
      search.value=''
      filter()
      refresh()
    }catch(e){
      if(version!==revision)return
      saved.hidden=true
      problem.textContent=e.message||'无法加载你的预设。'
      error.hidden=false
    }
  }
  function editItem(action,item){
    const deleting=action==='Delete'
    const {dialog,main,close}=ctx.modal((deleting?'删除':action==='Rename'?'重命名':'保存')+label+'预设',{cls:cls('-dialog')})
    const input=attr(h('input'),{type:'text',maxlength:64,'aria-label':'预设名称',placeholder:'预设名称'})
    input.value=item?.name??''
    const cancel=button('取消',close,'','secondary')
    const issue=attr(info(''),{role:'alert'})
    const submit=button(deleting?'删除':item?'重命名':'保存预设',async()=>{
      if(!deleting&&!input.value.trim()){
        issue.textContent='请输入预设名称。'
        input.focus()
        return
      }
      const busy=on=>{
        dialog.setAttribute('aria-busy',String(on))
        input.disabled=submit.disabled=cancel.disabled=dialog.querySelector('.modal-top button').disabled=on
      }
      busy(true)
      try{
        if(deleting)await remove(item.id)
        else if(item)await rename(item.id,input.value.trim())
        else await save(input.value.trim(),capture(ctx.s,side))
        close()
        ctx.notify(label+'预设'+(deleting?'已删除':item?'已重命名':'已保存到我的预设'))
        await reload()
      }catch(e){
        busy(false)
        issue.textContent=e.message||'无法更新你的预设。'
        if(!deleting)input.focus()
      }
    },deleting?'Trash2':'Save','primary')
    dialog.oncancel=e=>{if(submit.disabled)e.preventDefault()}
    input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();submit.click()}}
    const gesture=feet?'皮肤细节、静息卷曲与脚趾姿势':'皮肤细节与手指姿势'
    if(deleting)main.append(h('p','','删除“'+item.name+'”？使用此预设的角色将保留当前的'+plural+'。'))
    else main.append(input,info(item?'此名称会在此浏览器的所有项目中显示。':
      '保存'+target+'的造型、'+nailWord+'、'+gesture+'。此浏览器中的所有项目均可使用。'))
    main.append(issue,div('modal-bottom',cancel,submit))
    if(deleting)cancel.focus()
    else input.select()
  }
  function tile(item,personal){
    const pick=attr(button('',()=>{
      if(same(ctx.s,item.identity,side,pose()))return
      ctx.edit(s=>apply(s,item.identity,side,pose()))
    },'',cls('-pick'),item.description||item.name),{'aria-label':'将'+item.name+'应用到'+target})
    const thumb=attr(span(cls('-thumb'),thumbnail(ctx,item)),{'aria-hidden':true})
    const name=span(cls('-name'),item.name)
    if(!personal&&!optional&&items.length===1&&item.description){
      pick.classList.add('digit-library-featured')
      name.append(span('digit-library-description',item.description))
    }
    pick.append(thumb,name,icon('Check',12))
    const card=div(cls('-card'),pick)
    if(personal){
      const more=tool('Ellipsis',label+'预设选项 · '+item.name,()=>ctx.showMenu(more,[
        ['重命名预设','FileText',()=>editItem('Rename',item)],
        ['删除预设','Trash2',()=>editItem('Delete',item)]
      ]),cls('-menu'))
      card.append(more)
    }
    const cards=personal?custom:builtIn
    cards.push({item,pick,card})
    return card
  }
  const add=button('保存当前',()=>editItem('Save'),'Plus','secondary small','将'+target+'保存为可复用的'+label+'预设')
  const include=toggle(feet?'包含脚趾姿势':'包含手指姿势',pose().pose,on=>{ctx[poseKey]=on;refresh()})
  include.title=feet?'关闭后，应用预设时保留当前的脚趾弯曲与张开。':
    '开启后应用手指弯曲与张开。手腕保持当前姿势。'
  for(const entry of items){
    if(!entry.packages){
      grid.append(tile(entry,false))
      continue
    }
    const note=info('正在检查本地文件…')
    const retry=button('重试',()=>load(),'RefreshCw','link')
    const status=div(cls('-card')+' digit-library-setup',span('',entry.name),note,retry)
    grid.append(status)
    async function load(){
      retry.hidden=true
      try{
        const item=await optional()
        if(!status.isConnected)return
        status.replaceWith(tile(item,false))
        refresh()
      }catch{
        note.textContent='需要本地文件。见 设置 → 集成 → 资源包。'
        retry.hidden=false
      }
    }
    load()
  }
  ctx.watch(refresh)
  reload()
  return attr(div(cls()+' stack',titleRow(label+'身份',add),grid,saved,error,include),
    {role:'group','aria-label':label+'身份预设'})
}
