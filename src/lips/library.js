import {attr,button,choose,div,h,info,pressed,span,titleRow,toggle,tool} from '../app/ui.js'
import {listLipPresets,maxLipPresets,saveLipPreset,removeLipPreset} from '../app/storage.js'
import {captureLipPreset,applyLipPreset,checkedLipPreset,matchesLipPreset} from './recipe.js'
import './library.css'

export function lipLibrary(ctx){
  const project=ctx.lipScope==='project'
  const state=ctx.s
  const list=div('lip-library-grid')
  const scope=choose('嘴唇集合',[['library','我的库','Library'],['project','此项目','Folder']],
    project?'project':'library',id=>{ctx.lipScope=id;ctx.panel(true)})
  const pose=toggle('包含嘴部姿态',ctx.lipPose!==false,v=>{ctx.lipPose=v;refresh()})
  const available=()=>list.isConnected&&state===ctx.s
  let entries=[]
  const cards=[]
  function refresh(){
    const current=captureLipPreset(ctx.s)
    const matches=cards.filter(({row})=>matchesLipPreset(current,row,ctx.lipPose!==false))
    const selected=matches.find(({row})=>row.id===ctx.lipSelection)||matches[0]
    for(const card of cards)pressed(card.pick,card===selected)
  }
  function changeProject(rows){
    if(rows.length>maxLipPresets)throw Error('此项目已有 '+maxLipPresets+' 个嘴唇预设。请使用“我的库”或移除未使用的预设。')
    ctx.edit(s=>{s.lipLibrary=rows},'commit',{panel:true,scene:false})
  }
  async function put(input,toProject){
    const row=checkedLipPreset(input)
    if(toProject===project)ctx.lipSelection=row.id
    if(toProject)changeProject([row,...(ctx.s.lipLibrary||[]).filter(r=>r.id!==row.id)])
    else{
      await saveLipPreset(row)
      if(!project&&available())fill([row,...entries.filter(r=>r.id!==row.id)])
    }
    ctx.notify(toProject?'已添加“'+row.name+'” · 保存此项目以保留。':'“'+row.name+'”已保存到我的库。')
  }
  function naming(existing){
    if(ctx.loading||ctx.pending||ctx.motion.active)return ctx.notify('请先结束编辑并停止播放，再保存嘴唇。')
    const {main,close}=ctx.modal(existing?'重命名嘴唇预设':'保存嘴唇预设')
    const name=attr(h('input','hair-name'),{'aria-label':'嘴唇预设名称',maxlength:64})
    name.value=existing?.name||('嘴唇 '+(entries.length+1))
    const save=button(existing?'重命名':'保存预设',async()=>{
      const title=name.value.trim()
      if(!title)return name.focus()
      close()
      if(!available())return
      try{
        if(existing)return await put({...existing,name:title},project)
        const snapshot=ctx.snapshot(),recipe=captureLipPreset(snapshot)
        const thumb=await ctx.task('正在渲染嘴唇预览……',async()=>{
          const {renderLipThumbnail}=await import('./library-render.js')
          return renderLipThumbnail(ctx,snapshot)
        })
        if(thumb&&available())await put({...recipe,id:crypto.randomUUID(),name:title,thumb},project)
      }catch(e){ctx.error(e)}
    },'保存','primary')
    name.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();save.click()}}
    main.append(name,info(project?'形状、表面和嘴部姿态会随此项目一起保存。':'形状、表面和嘴部姿态将在此浏览器中的所有项目可用。'),
      div('modal-bottom',button('取消',close,'','secondary'),save))
    name.select()
  }
  function apply(preset){
    try{
      if(!available())return
      if(ctx.loading||ctx.pending||ctx.motion.active||ctx.comparing)return ctx.notify('请先结束编辑、停止播放并关闭对比，再应用嘴唇。')
      const withPose=ctx.lipPose!==false
      ctx.lipSelection=preset.id
      if(matchesLipPreset(captureLipPreset(ctx.s),preset,withPose)&&ctx.s.look.shade==='studio')return refresh()
      ctx.edit(s=>{
        applyLipPreset(s,preset,withPose)
        s.look.shade='studio'
      },'commit',{panel:true})
    }catch(e){ctx.error(e)}
  }
  function tile(row){
    const pick=attr(button('',()=>apply(row),'','lip-library-pick',row.name),{'aria-label':'使用嘴唇预设 · '+row.name})
    pick.append(attr(h('img'),{alt:'',src:row.thumb}),span('',row.name))
    cards.push({row,pick})
    const menu=tool('Ellipsis','嘴唇预设选项 · '+row.name,()=>ctx.showMenu(menu,[
      [project?'复制到我的库':'复制到此项目','Copy',async()=>{
        try{await put({...row,id:crypto.randomUUID()},!project)}catch(e){ctx.error(e)}
      }],
      ['重命名嘴唇预设','FileText',()=>naming(row)],
      null,
      ['移除嘴唇预设','Trash2',async()=>{
        if(!window.confirm('要从'+(project?'此项目':'我的库')+'移除“'+row.name+'”吗？当前嘴唇和已保存的副本将保持不变。'))return
        try{
          if(project)changeProject(ctx.s.lipLibrary.filter(r=>r.id!==row.id))
          else{
            await removeLipPreset(row.id)
            if(available())fill(entries.filter(r=>r.id!==row.id))
          }
        }catch(e){ctx.error(e)}
      }]
    ]),'lip-library-menu')
    return div('lip-library-card',pick,menu)
  }
  function fill(rows){
    entries=rows
    cards.length=0
    list.replaceChildren(...rows.map(tile))
    if(!rows.length)list.append(button('保存当前嘴唇',()=>naming(),'Plus','lip-library-new'))
    refresh()
  }
  fill(project?ctx.s.lipLibrary||[]:[])
  if(!project)listLipPresets().then(rows=>{if(available())fill(rows)}).catch(e=>ctx.error(e))
  ctx.watch(refresh)
  const save=button('保存预设',()=>naming(),'Plus','link')
  return div('stack lip-library',titleRow('嘴唇库',save),scope,list,pose)
}
