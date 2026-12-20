import {attr,button,choose,div,h,info,pressed,span,titleRow,toggle,tool} from './ui.js'
import {stateFor} from './runtime.js'
import {captureFace,useFace,sameFace,presetCards,selectedFace,setFaceIdentity} from './face-recipe.js'
import {faceCards} from '../head/catalog.js'
import {activePipeline} from '../studio/preview-pipelines.js'
import {checkedFace,checkedRecipe,listFaces,saveFace,removeFace,readProject,projectTypes} from './storage.js'
import {facePackages,localFacePackages,faceRecipe,installed,readLibraryFile} from '../content/character-library.js'
import {createPortraitSampler} from './auto-align/portrait-sampler.js'
import {cameraDefaults} from './reference-data.js'
import {hasRegions} from '../head/regions.js'
import {prepareEyeSurfaces} from '../portrait/eye-accessories.js'
import {prepareLookEyes} from '../portrait/eye-atlas.js'
import {prepareMakeup} from '../portrait/makeup-material.js'
import './face-library.css'

// Use an independent neutral portrait. The viewport might be showing the
// back of the head, a motion frame, a reference overlay or a wireframe.
async function portrait(ctx,recipe){
  const size=224,s=ctx.snapshot()
  useFace(s,recipe,true)
  s.head.expression={};s.head.rawExpression={}
  if(s.head.teeth)delete s.head.teeth.jawOpen
  s.pose='a';s.angles={};s.translations={};s.poseOffsets=null
  const l=s.look
  Object.assign(l,{shade:'studio',hair:'none',showHair:false,clothing:false})
  delete l.groom
  const height=l.animeFace&&activePipeline(l).id==='anime' ? .314 : .234
  s.attachments={faceReferenceFront:{height,x:0,y:.005,rotation:0,camera:{...cameraDefaults,pivot:0}}}
  if(hasRegions(s.head))await ctx.body.head.enableCreator()
  await Promise.all([prepareEyeSurfaces(l),prepareLookEyes(l),prepareMakeup(l.creatorMakeup)])
  const sampler=await createPortraitSampler(ctx,s,{photo:{width:size,height:size,ratio:1}})
  try{
    const {data}=await sampler.render()
    const canvas=Object.assign(h('canvas'),{width:size,height:size})
    const g=canvas.getContext('2d')
    g.putImageData(new ImageData(data,size,size),0,0)
    g.globalCompositeOperation='destination-over'
    g.fillStyle='#3b3938';g.fillRect(0,0,size,size)
    return canvas.toDataURL('image/jpeg',.9)
  }finally{sampler.dispose()}
}

// Starter and downloadable faces use finished portraits from the web build.
// Only saving a personal or project face should render the character.
const faceThumb=id=>'./thumbs/faces/'+id+'.webp'
const recipes=new Map()
async function packageFace(item){
  const bytes=await readLibraryFile(item.keys[0])
  const {thumb,...data}=faceRecipe(item,bytes)
  const recipe=checkedRecipe({...data,recommendedFill:item.recommendedFill})
  return {name:item.title,packageId:item.id,thumb:thumb??faceThumb(item.id),...recipe}
}

export function faceLibrary(ctx){
  const list=div('saved-face-grid')
  const rows=ctx.s.faceLibrary||[]
  // Use the same starter appearance that supplies the Neutral portrait.
  const defaults=stateFor('asian','epic')
  const builtins=Object.entries(faceCards).map(([id,face])=>{
    const s={...defaults,look:{...defaults.look}}
    setFaceIdentity(s,id)
    return {...captureFace(s),name:face.label,thumb:faceThumb(id)}
  })
  const light=toggle('包含已保存的光照',!!ctx.faceLight,v=>{ctx.faceLight=v;ctx.refresh()})
  function projectEdit(items){
    if(items.length>64)throw Error('此项目已有 64 个面部。请将面部保存到我的库，或移除未使用的面部。')
    ctx.edit(s=>{s.faceLibrary=items},'commit',{panel:true,scene:false})
  }
  async function put(row,inProject){
    if(inProject){
      const next=rows.filter(x=>x.id!==row.id)
      projectEdit([row,...next])
    }else{
      await saveFace(row)
      if(list.isConnected)ctx.panel(true)
    }
    ctx.notify(inProject?'已添加 '+row.name+' · 保存项目以保留。':'已将 '+row.name+' 保存到我的库。')
  }
  function nameFace(source,initial,existing,local=false){
    const destination=choose('保存到',[['library','我的库','Library'],['project','此项目','Folder']],
      local?'project':'library',id=>{
        local=id==='project'
        for(const btn of destination.children)pressed(btn,btn.dataset.id===id)
      })
    const {main,close}=ctx.modal(existing?'重命名面部':'保存面部')
    const input=attr(h('input','hair-name'),{'aria-label':'面部名称',maxlength:64})
    input.value=initial.slice(0,64)
    const save=button(existing?'重命名':'保存面部',async()=>{
      const name=input.value.trim()
      if(!name)return input.focus()
      close()
      try{
        if(existing)return await put({...existing,name},local)
        const recipe=captureFace(source)
        const thumb=await ctx.task('正在渲染面部肖像…',()=>portrait(ctx,recipe))
        if(!thumb||!list.isConnected)return
        await put(checkedFace({id:crypto.randomUUID(),name,thumb,...recipe}),local)
      }catch(e){ctx.error(e)}
    },'保存','primary')
    input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();save.click()}}
    main.append(input,existing?info(local?'仅此项目。':'此浏览器中的所有项目。'):destination,
      div('modal-bottom',button('取消',close,'','secondary'),save))
    input.select()
  }
  function apply(row){
    if(sameFace(ctx.s,row,ctx.faceLight)&&(!row.recommendedFill||activePipeline(ctx.s.look).id===row.recommendedFill))return
    ctx.task('正在应用 '+row.name+'…',async()=>{
      const s=ctx.snapshot()
      useFace(s,row,ctx.faceLight)
      await ctx.replace(s,{fit:false,keep:true})
    })
  }
  function update(row,local,scope){
    const {main,close}=ctx.modal('更新面部预设')
    const save=button('更新预设',async()=>{
      close()
      try{
        const recipe=captureFace(ctx.s)
        const thumb=await ctx.task('正在渲染面部肖像…',()=>portrait(ctx,recipe))
        if(thumb&&list.isConnected)await put(checkedFace({...row,thumb,...recipe}),local)
      }catch(e){ctx.error(e)}
    },'保存','primary')
    main.append(info('用当前面部替换“'+row.name+'”在'+scope+'中的内容？'),
      div('modal-bottom',button('取消',close,'','secondary'),save))
  }
  function actions(row,local,paired){
    const scope=local?'此项目':'我的库'
    const suffix=paired?' · '+scope:''
    return [
      ...(!paired?[[local?'复制到我的库':'复制到此项目','Copy',async()=>{
        try{await put({...row,id:crypto.randomUUID()},!local)}catch(e){ctx.error(e)}
      }]]:[]),
      ['用当前面部更新'+suffix,'Save',()=>update(row,local,scope)],
      ['重命名面部'+suffix,'FileText',()=>nameFace(null,row.name,row,local)],
      ['移除面部'+suffix,'Trash2',async()=>{
        if(!window.confirm('从'+scope+'移除“'+row.name+'”？当前面部和已保存的副本将保持不变。'))return
        try{
          if(local)projectEdit(rows.filter(x=>x.id!==row.id))
          else{await removeFace(row.id);if(list.isConnected)ctx.panel(true)}
        }catch(e){ctx.error(e)}
      }]
    ]
  }
  let cards=[]
  function tile({row,project,personal}){
    const pick=attr(button('',()=>apply(row),'','saved-face-pick',row.name),{'aria-label':'使用面部 · '+row.name})
    if(row.thumb)pick.append(attr(h('img'),{alt:'',src:row.thumb,draggable:false}))
    pick.append(span('',row.name))
    if(!project&&!personal)return div('saved-face',pick)
    const menu=tool('Ellipsis','面部选项 · '+row.name,()=>ctx.showMenu(menu,[
      ...(personal?actions(personal,false,!!project):[]),
      ...(personal&&project?[null]:[]),
      ...(project?actions(project,true,!!personal):[])
    ]),'saved-face-more')
    return div('saved-face',pick,menu)
  }
  const refresh=()=>{
    if(ctx.pending)return
    const selected=selectedFace(ctx.s,cards,ctx.faceLight)
    for(const [i,button] of list.querySelectorAll('.saved-face-pick').entries())pressed(button,i===selected)
  }
  let personal=[]
  const packages=[],offers=div('stack')
  function fill(){
    cards=presetCards([...builtins,...packages],rows,personal)
    list.replaceChildren(...cards.map(tile))
    light.hidden=!rows.length&&!personal.length&&!packages.length
    refresh()
  }
  fill()
  listFaces().then(items=>{if(list.isConnected){personal=items;fill()}}).catch(e=>ctx.error(e))
  for(const item of [...facePackages,...localFacePackages])(async()=>{
    if(!await installed(item)){
      recipes.delete(item.revision)
      if(item.distributable&&list.isConnected)offers.append(button(item.title+' · 安装包',()=>ctx.preferences('packages'),'Download','secondary fill'))
      return
    }
    if(!list.isConnected)return
    if(!recipes.has(item.revision))recipes.set(item.revision,packageFace(item).catch(error=>{
      recipes.delete(item.revision)
      throw error
    }))
    const row=await recipes.get(item.revision)
    if(!list.isConnected)return
    packages.push(row)
    fill()
  })().catch(e=>{if(list.isConnected)ctx.error(e)})
  ctx.watch(refresh)
  const file=attr(h('input'),{type:'file',accept:projectTypes,'aria-label':'面部来源项目'})
  file.hidden=true
  file.onchange=async()=>{
    const chosen=file.files?.[0]
    file.value=''
    if(!chosen)return
    const source=await ctx.task('正在读取面部…',async()=>{
      const s=await readProject(new Uint8Array(await chosen.arrayBuffer()),ctx.library,{faceOnly:true})
      captureFace(s)
      return s
    })
    if(source&&list.isConnected)nameFace(source,chosen.name.replace(/\.(humanoit|ultrahuman|forma)$/i,''))
  }
  const tools=div('saved-face-actions',
    button('导入面部',()=>file.click(),'FileUp','link','从另一个 Humanoit 项目中复制当前面部'),
    button('保存当前',()=>nameFace(ctx.s,ctx.s.name),'Plus','secondary','将当前面部保存到此集合'))
  return div('pad stack saved-faces',titleRow('面部预设',tools),list,offers,light,file)
}
