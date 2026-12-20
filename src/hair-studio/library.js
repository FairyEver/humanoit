import {preference} from '../app/preferences.js'
import {researchHair} from './export-terms.js'
import {listHairstyles,saveHairstyle,removeHairstyle,saveAsset,listRecentHairstyles,removeRecentHairstyle,saveRecentHairstyle} from '../app/storage.js'
import {attr,h,div,span,info,button,tool,titleRow,pressed,icon} from '../app/ui.js'
import {validHairstyle,hairstyleLimit} from '../platform/hairstyles.js'
import {retiredCut,validateGroom} from './curves.js'
import {hairThumbnail} from './mannequin.js'
import {hairPackages,installed,readLibraryFile} from '../content/character-library.js'

async function readHairBytes(name,bytes){
  const {readStyle}=await import('./bake.js')
  // readStyle wraps an ArrayBuffer without copying and validates the solved
  // wig. Preserve the exact range if an adapter returned a partial view.
  const source=bytes instanceof Uint8Array&&bytes.byteLength===bytes.buffer.byteLength?bytes.buffer:bytes
  const {groom,color,asset}=readStyle(source)
  const item=asset?await saveAsset(asset,name):null
  return {groom,color,item,name:name.replace(/\.hair$/i,'')}
}

export async function readHairFile(file){
  return readHairBytes(file.name,await file.arrayBuffer())
}

// A package supplies the initial recipe. Project edits and exports use a
// local copy of the solved curves, just like a manually opened .hair file.
export async function readPackageHair(item,signal){
  const bytes=await readLibraryFile(item.keys[1],signal)
  if(signal?.aborted)return
  const style=await readHairBytes(item.title+'.hair',bytes)
  if(!signal?.aborted)return {...style,id:'library:'+item.id}
}

export function setHairStyle(state,{groom,color,item,name,id,recentId}){
  validateGroom(groom,!!item)
  Object.assign(state.look,{hair:'studio',groom:{...structuredClone(groom),title:name,libraryId:id||'',recentId:id?'':recentId||''},
    hairColor:color,showHair:true,head:'none',shade:'studio'})
  if(item)state.attachments.groom=item
  else delete state.attachments.groom
}

// Capture the finished preview while its strand mesh is still mounted.
// Color changes update that same row. A refit gets its own row on completion.
export function rememberPreview(ctx,draft){
  const {renderer,figure}=ctx.stage
  const thumb=hairThumbnail(renderer,figure.studio,draft.color)
  return saveRecentHairstyle(ctx.s.hairHistoryId,{...draft,thumb})
}

// Restoring attachments through setup keeps undo/redo, the fitted source
// mesh and the current project's other assets in sync.
export function applyStyle(ctx,entry){
  return ctx.task('正在应用发型…',async()=>{
    // Large workspace archives are opened only on demand. Read through the
    // ordinary importer so undo and saved projects own a copy of the asset.
    const state=ctx.s
    const style=entry.load?await entry.load():entry
    if(!style||state!==ctx.s)return
    const next=ctx.snapshot()
    setHairStyle(next,style)
    await ctx.replace(next,{fit:false,id:ctx.saveId})
    ctx.focus('head')
  })
}

export function saveRow(ctx,entry,done){
  const name=attr(h('input','hair-name'),{'aria-label':'发型名称',maxlength:64,placeholder:'为此发型命名'})
  name.value=entry.name||''
  const save=button('保存到发型库',async()=>{
    if(!name.value.trim()){name.focus();return}
    save.disabled=true
    try{
      const {renderer,figure}=ctx.stage
      const item=entry.item
      const color=entry.color
      const thumb=entry.thumb||hairThumbnail(renderer,figure.studio,color)
      const row=await saveHairstyle({name:name.value,thumb,groom:structuredClone(entry.groom),color,item})
      if(save.isConnected)done(row)
      ctx.notify('已将 '+row.name+' 保存到发型库')
    }catch(e){ctx.error(e)}
    finally{save.disabled=false}
  },'保存','primary')
  name.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();save.click()}}
  const box=div('groom-row hair-save',name,save)
  if(!entry.thumb)ctx.watch(()=>{box.hidden=!ctx.stage.figure.studio.root.visible})
  return box
}

export function libraryPanel(ctx,{open,generate,edit,remove,forget,signal}){
  const state=ctx.s,{look,attachments}=state,groom=look.groom
  const area=div('stack'),grid=div('hair-library')
  const hideResearch=preference('hideResearchHair')
  const active=look.hair==='studio'&&groom&&!groom.pending
  if(look.hair==='none'&&retiredCut(groom?.cut))
    area.append(info('已保存的发型不再可用。在选择其他样式前，本项目会保留其编辑内容。'))
  if(look.hair!=='none'){
    const current=active?(groom.title||attachments.groom?.name||'当前发型'):'当前发型'
    const actions=div('groom-row')
    if(active)actions.append(button('编辑发型',edit,'Scissors','secondary'))
    actions.append(button('移除头发',remove,'X','secondary'))
    area.append(titleRow(current),actions)
    const studio=ctx.stage?.figure?.studio
    if(active&&researchHair(groom,studio?.asset,studio?.assetId??attachments.groom?.id))
      area.append(info('SAFE-Hair · 仅限内部非商业研究用途。'))
    if(active){
      const save=button('保存到发型库',()=>{
        const editor=saveRow(ctx,{groom,item:attachments.groom,get color(){return look.hairColor}},row=>{
          ctx.edit(st=>Object.assign(st.look.groom,{title:row.name,libraryId:row.id}),'commit',{panel:true,scene:false})
        })
        save.replaceWith(editor)
        const input=editor.querySelector('input')
        input.value=current==='当前发型'?'':current
        input.select()
      },'保存','secondary fill')
      ctx.watch(()=>{save.disabled=!ctx.stage.figure.studio.root.visible})
      area.append(save)
    }
  }
  const recentGrid=div('hair-library hair-recent')
  const recent=div('stack',titleRow('最近使用',span('hint','本项目')),recentGrid)
  recent.hidden=true
  function promote(entry){
    const {main,close}=ctx.modal('添加到发型库')
    const editor=saveRow(ctx,entry,row=>{
      close()
      if(grid.isConnected)grid.prepend(card(row))
    })
    main.append(info('为此副本命名即可在所有项目中使用，原发型仍保留在「最近使用」中。'),editor)
    editor.querySelector('input').select()
  }
  function recentOptions(box,entry){
    const options=tool('Ellipsis','管理 '+entry.name,()=>ctx.showMenu(options,[
      ['添加到发型库','Library',()=>promote(entry)],
      ['从项目中移除','Trash2',async()=>{
        if(!window.confirm('要将“'+entry.name+'”从「最近使用」中移除吗？当前发型和发型库中的副本会保留。'))return
        try{
          await removeRecentHairstyle(state.hairHistoryId,entry.recentId)
          forget(entry.recentId)
          box.remove()
          recent.hidden=!recentGrid.childElementCount
        }catch(e){ctx.error(e)}
      },'','danger']
    ]),'hair-options')
    options.setAttribute('aria-haspopup','menu')
    box.append(options)
    box.oncontextmenu=e=>{e.preventDefault();options.click()}
  }
  function card(entry){
    const {id,name,thumb}=entry
    const image=attr(h('img'),{alt:''})
    const placeholder=()=>div('hair-preview',icon('Scissors',22))
    if(entry.builtIn)image.onerror=()=>image.replaceWith(placeholder())
    if(thumb)image.src=thumb
    // A native project has no browser folder ID. Resolve its relative style
    // only inside the workspace that supplied the open project file.
    const source=entry.workspace
    const local=source?.folderId&&ctx.origin?.file&&source.folderId===ctx.origin.folderId&&
      groom?.libraryId==='folder:local:'+source.file
    const selected=active&&(entry.recentId?!groom.libraryId&&groom.recentId===entry.recentId:groom.libraryId===id||local)
    const pick=pressed(attr(h('button','hair-card',thumb?image:placeholder(),span('',researchHair(entry.groom,undefined,entry.item?.id)?'仅限研究 · '+name:name)),{'aria-label':'应用 '+name,title:'应用 '+name}),selected)
    pick.onclick=()=>applyStyle(ctx,entry)
    const box=div('hair-tile',pick)
    if(entry.recentId)recentOptions(box,entry)
    else if(!entry.builtIn){
      box.append(tool('Trash2','从发型库删除 '+name,async()=>{
        if(!window.confirm('要从发型库中移除“'+name+'”吗？已保存的项目会保留各自的副本。'))return
        try{await removeHairstyle(id);box.remove()}catch(e){ctx.error(e)}
      },'hair-trash'))
    }
    return box
  }
  const add=button('生成新发型',generate,'Plus','hair-new')
  grid.append(add)
  const offers=div('stack')
  // Only the small mannequin portrait is loaded while browsing. Applying
  // the cut follows the same editable, project-owned path as a .hair file.
  for(const item of hairPackages)(async()=>{
    if(!await installed(item,signal)){
      if(!signal.aborted)offers.append(button(item.title+' · 资源包',()=>ctx.preferences('packages'),'Download','secondary fill'))
      return
    }
    const [preview]=item.keys
    const bytes=await readLibraryFile(preview,signal)
    if(signal.aborted)return
    const thumb=URL.createObjectURL(new Blob([bytes],{type:'image/jpeg'}))
    signal.addEventListener('abort',()=>URL.revokeObjectURL(thumb),{once:true})
    const id='library:'+item.id
    grid.prepend(card({name:item.title,id,thumb,builtIn:true,load:()=>readPackageHair(item,signal)}))
  })().catch(e=>{if(!signal.aborted)ctx.error(e)})
  const available=row=>!retiredCut(row.groom?.cut)&&(!hideResearch||!researchHair(row.groom,undefined,row.item?.id))
  listHairstyles().then(rows=>{
    if(grid.isConnected)grid.prepend(...rows.filter(available).map(card))
  }).catch(e=>ctx.error(e))
  listRecentHairstyles(state.hairHistoryId).then(rows=>{
    if(!recent.isConnected)return
    recentGrid.append(...rows.filter(available).map(card))
    recent.hidden=!recentGrid.childElementCount
  }).catch(e=>ctx.error(e))
  const workspace=div('stack hair-workspace')
  workspace.hidden=true
  area.append(workspace,recent,titleRow('发型库',open),offers,grid,info('已保存的发型可在此浏览器的所有项目中使用。'))
  workspaceStyles(workspace,card,signal)
  return area
}

// A malformed row must not prevent neighboring styles from loading.
function validWorkspaceRow(row){
  return validHairstyle(row?.file)&&typeof row.name==='string'&&row.name.trim()&&
    typeof row.version==='string'&&row.version&&Number.isFinite(row.updated)&&
    Number.isSafeInteger(row.size)&&row.size>0&&row.size<=hairstyleLimit(false)&&
    (row.folderId===undefined||typeof row.folderId==='string'&&row.folderId)
}

// Files in Projects/Hairstyles belong to the workspace, separately from
// browser saves. Never delete a file or implicitly overwrite a library row.
async function workspaceStyles(area,card,signal){
  const {projectStore}=await import('../app/project-catalog.js')
  if(!projectStore?.listHairstyles||signal.aborted)return
  const grid=div('hair-library'),description=attr(info(''),{role:'status'})
  const refresh=tool('RefreshCw','刷新工作区发型',list)
  area.append(titleRow('工作区发型',refresh),grid,description)
  const connect=projectStore.choose?button('',connectFolder,'FolderOpen','secondary fill'):null
  const label=span('')
  if(connect){connect.append(label);area.append(connect)}
  const previews=new Map()
  const observer=new IntersectionObserver(entries=>{
    for(const {target,isIntersecting} of entries){
      if(!isIntersecting)continue
      observer.unobserve(target)
      const row=previews.get(target)
      previews.delete(target)
      if(row)preview(target,row)
    }
  })
  function clear(){
    observer.disconnect()
    previews.clear()
  }
  signal.addEventListener('abort',clear,{once:true})
  window.addEventListener('humanoit-projects-changed',list,{signal})
  let generation=0
  async function connectFolder(){
    if(signal.aborted||projectStore.connected)return
    const current=generation
    connect.disabled=true
    try{
      // The store announces a successful choice or permission change.
      if(projectStore.projectsName)await projectStore.authorize()
      else await projectStore.choose()
    }catch(error){
      if(!signal.aborted&&current===generation&&error.name!=='AbortError')
        description.textContent=error.message||'无法打开 Projects 文件夹。'
    }finally{connect.disabled=false}
  }
  async function preview(target,row){
    try{
      const bytes=await projectStore.readHairstyle(row,true)
      if(!target.isConnected||signal.aborted)return
      const image=attr(h('img'),{alt:''})
      const url=URL.createObjectURL(new Blob([bytes],{type:'image/jpeg'}))
      try{
        image.src=url
        await image.decode()
        if(!signal.aborted)target.querySelector('.hair-preview')?.replaceWith(image)
      }finally{URL.revokeObjectURL(url)}
    }catch{
      // A missing or damaged sidecar leaves the style and its icon usable.
    }
  }
  async function list(){
    const current=++generation
    const active=()=>current===generation&&!signal.aborted
    refresh.disabled=true
    clear()
    grid.replaceChildren()
    grid.hidden=true
    try{
      if(connect){
        connect.hidden=projectStore.connected
        refresh.hidden=!connect.hidden
        if(!connect.hidden){
          const folder=projectStore.projectsName
          area.hidden=false
          label.textContent=folder?'允许访问':'选择 Projects 文件夹'
          description.textContent=folder?'重新连接“'+folder+'”以查看其中的发型。':
            '选择您的 Humanoit 项目文件夹以查看其中的发型。'
          return
        }
      }
      const listed=await projectStore.listHairstyles()
      if(!active())return
      if(!Array.isArray(listed))throw Error('无法读取 Projects/Hairstyles。')
      const rows=listed.filter(validWorkspaceRow)
      for(const row of rows){
        const id='folder:'+(row.folderId??'local')+':'+row.file
        const tile=card({id,name:row.name,workspace:row,builtIn:true,async load(){
          if(!active())return
          const bytes=await projectStore.readHairstyle(row)
          if(!active())return
          const entry=await readHairBytes(row.file,bytes)
          if(active())return {...entry,id}
        }})
        grid.append(tile)
        if(row.hasThumbnail===true){previews.set(tile,row);observer.observe(tile)}
      }
      grid.hidden=!rows.length
      area.hidden=!connect&&!rows.length
      const path=(projectStore.projectsName||'Projects')+'/Hairstyles'
      description.textContent=rows.length?'来自 '+path+'。将编辑保存到发型库可保留独立副本。':
        '请将 .hair 文件放入 '+path+'，然后刷新。'
    }catch(error){
      if(!active())return
      area.hidden=false
      description.textContent=error.message||'无法读取 Projects/Hairstyles。'
    }finally{if(current===generation)refresh.disabled=false}
  }
  await list()
}
