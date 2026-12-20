import {catalog,levels,slotKeys,slotFile,slotTitle,materialFiles,newSlotSet,localMaterial,resolveInstance,materialDocument,readMaterialDocument,allowRough,allowMetal,allowSpec} from '../studio/material-slots.js'
import {readInstance,materialFileLimit} from '../studio/material-instance.js'
import {graphFields} from '../portrait/eye-graph.js'
import {surfaces} from '../portrait/eye-materials.js'
import {getAsset,saveAsset} from './storage.js'
import {attr,h,button,choose,component,div,download,info,readFile,row,section,select,slug,span,toggle,tool} from './ui.js'
import './material-panel.css'

const settings=s=>s.look.creatorMaterials??=newSlotSet()
const current=(s,key)=>s.look.creatorMaterials?.items[key]
const setKey=(ctx,key)=>{ctx.materialKey=key;ctx.panel(true)}
function bind(s,key,item,file){
  const m=settings(s)
  m.items[key]=item
  if(levels.includes(key))m.lod=key
  if(file)s.attachments[slotFile(key)]=file
  else delete s.attachments[slotFile(key)]
}
async function load(ctx,key){
  const file=await readFile('.uasset,.json')
  if(!file)return
  return ctx.task('正在打开材质…',async()=>{
    if(file.size>materialFileLimit)throw Error('请选择小于 32 MB 的材质。')
    const s=ctx.snapshot(),bytes=new Uint8Array(await file.arrayBuffer())
    let item,source
    if(/\.uasset$/i.test(file.name)){
      const data=readInstance(bytes)
      item=resolveInstance(key,data).item
      source=await saveAsset(bytes,file.name,{format:'ue-material'})
    }else{
      if(bytes.length>2000000)throw Error('请选择小于 2 MB 的材质 JSON 文件。')
      item=readMaterialDocument(JSON.parse(new TextDecoder().decode(bytes)))
    }
    bind(s,key,item,source)
    s.look.shade='studio'
    settings(s).enabled=true
    await ctx.replace(s,{id:ctx.saveId,fit:false,keep:true})
    ctx.notify('已加载 '+item.name)
  })
}
function sourcePanel(ctx,key,item){
  const {source}=item
  if(!source)return
  const {used}=resolveInstance(key,source)
  const file=ctx.s.attachments[slotFile(key)]
  const summary=div('slot-source',span('slot-asset',source.asset),info(source.parent))
  const values=Object.entries(source.parameters)
  const maps=Object.entries(source.textures)
  summary.append(info(used.length+' / '+values.length+' 个数值已映射。'+maps.length+' 个贴图引用。'+
    (graphFields(key,source).length?'使用已拟合的眼球表面和本地着色器。':'其他 Unreal 图表和外部贴图需要单独烘焙。')))
  const fmt=v=>typeof v==='number'?String(+v.toFixed(5)):v
  const format=v=>Array.isArray(v)?v.map(fmt).join(', '):fmt(v)??'无'
  function table(name,items){
    if(!items.length)return
    summary.append(h('details','slot-params',h('summary','',name+' · '+items.length),
      items.map(([k,v])=>div('slot-value',span('',k),span('',format(v))))))
  }
  table('导入时已映射',values.filter(([k])=>used.includes(k)))
  table('仅存储',values.filter(([k])=>!used.includes(k)))
  table('引用的贴图',maps)
  if(file)summary.append(button('保存原始 .uasset',()=>ctx.task('正在读取原始文件…',async()=>{
    download(await getAsset(file.id),file.name)
  }),'Download','link'))
  const local=source.parent===surfaces[key]?.parent
  return section(ctx,local?'Humanoit 来源':'Unreal 来源',[summary],true)
}
function editInstance(ctx,key,item){
  const get=s=>current(s,key)
  const change=(write,phase='commit',panel=false)=>ctx.edit(s=>write(get(s)),phase,{panel})
  const box=attr(h('input','pg-input'),{'aria-label':'材质名称',maxLength:160})
  box.value=item.name
  box.onchange=()=>{
    const value=box.value.trim()||get(ctx.s).name
    box.value=value
    change(x=>x.name=value)
  }
  const tint=attr(h('input'),{type:'color','aria-label':'材质颜色'})
  const hex=attr(h('input','pg-input slot-hex'),{'aria-label':'材质十六进制',maxLength:7,spellcheck:false})
  tint.oninput=()=>change(x=>x.color=tint.value,'drag')
  tint.onchange=()=>change(x=>x.color=tint.value,'end')
  hex.onchange=()=>{
    const value='#'+hex.value.trim().replace(/^#/,'').toLowerCase()
    if(/^#[0-9a-f]{6}$/.test(value))change(x=>x.color=value)
    else hex.value=get(ctx.s).color||''
  }
  for(const input of [box,hex])input.onkeydown=e=>{
    if(e.key==='Escape')input.value=input===box?get(ctx.s).name:get(ctx.s).color||''
    if(e.key==='Escape'||e.key==='Enter'){e.preventDefault();e.stopPropagation();input.blur()}
  }
  const swatch=h('label','slot-swatch',tint)
  const clear=tool('X','移除材质着色',()=>change(x=>delete x.color,'commit',true))
  ctx.watch(()=>{
    const value=get(ctx.s)?.color
    swatch.style.backgroundColor=value||'transparent'
    clear.disabled=!value
    tint.value=value||'#ffffff'
    if(document.activeElement!==hex)hex.value=value||''
    hex.placeholder='原始'
  })
  const slider=(id,label,def,max=1)=>component(ctx,{id,label,min:0,max,step:.01,default:def},get)
  const fields=[row('名称',box),row('颜色',div('slot-tint',swatch,hex,clear)),
    slider('strength','强度',1)]
  if(allowRough(key))fields.push(slider('roughness','粗糙度',.5))
  if(allowMetal(key))fields.push(slider('metal','金属度',0))
  if(allowSpec(key))fields.push(slider('specular','高光',.5))
  if(item.roughGain!==undefined)fields.push(slider('roughGain','粗糙度增益',1,4))
  if(item.specGain!==undefined)fields.push(slider('specGain','高光增益',1,4))
  function copy(keys){
    ctx.edit(s=>{
      const file=s.attachments[slotFile(key)],lod=settings(s).lod
      keys.filter(k=>k!==key).forEach(k=>bind(s,k,structuredClone(get(s)),file&&{...file}))
      settings(s).lod=lod
    },'commit',{panel:true})
  }
  if(levels.includes(key))fields.push(button('复制到所有面部层级',()=>copy(levels),'Copy','link'))
  for(const pair of [['EyeLeft','EyeRight'],['Eyelashes','EyelashesHiLods']]){
    if(pair.includes(key))fields.push(button('复制到 '+slotTitle[pair.find(x=>x!==key)],()=>copy(pair),'Copy','link'))
  }
  fields.push(div('split',
    button('保存材质',()=>download(JSON.stringify(materialDocument(get(ctx.s)),null,2),slug(get(ctx.s).name)+'.material.json','application/json'),'Download','secondary small'),
    button('移除',()=>ctx.edit(s=>{
      const m=settings(s)
      delete m.items[key];delete s.attachments[slotFile(key)]
      if(!Object.keys(m.items).length)m.enabled=false
    },'commit',{panel:true}),'Trash2','secondary small')))
  return section(ctx,'材质实例',fields,true)
}
function eyePanel(ctx,key,item){
  const fields=graphFields(key,item.source)
  if(!fields.length)return []
  const details=[],main=[]
  for(const c of fields){
    const target=c.id.includes('_')?details:main
    target.push(component(ctx,c,s=>current(s,key)?.graph,{places:c.id==='Opacity'?3:2}))
  }
  const result=[section(ctx,key==='EyeShell'?'眼球遮蔽':'泪膜',main,true)]
  if(details.length)result.push(section(ctx,'眼睑遮罩',details,false))
  return result
}
export function addEyeSurfaces(s){
  const next=!s.look.creatorMaterials,m=settings(s)
  if(next)m.inherit=true
  m.enabled=true;m.lod='LOD0';s.look.shade='studio'
  for(const [key,source] of Object.entries(surfaces)){
    if(!m.items[key])bind(s,key,resolveInstance(key,source).item)
  }
}
export function materialNav(ctx){
  return div('pad',choose('覆盖类型',[['maps','贴图'],['materials','材质槽']],ctx.materialPage?'materials':'maps',v=>{
    if(v==='materials')ctx.leaveTextureInspection()
    ctx.materialPage=v==='materials';ctx.panel(true)
  }))
}
export function materialPanel(ctx){
  const m=ctx.s.look.creatorMaterials||newSlotSet(),key=slotKeys.includes(ctx.materialKey)?ctx.materialKey:m.lod
  const item=m.items[key],count=Object.keys(m.items).length
  const options=div('pad stack',toggle('启用材质覆盖',m.enabled,on=>ctx.edit(s=>{
    settings(s).enabled=on
    if(on)s.look.shade='studio'
  },'commit',{panel:true})))
  if(m.enabled){
    options.append(toggle('继承界面参数和源贴图',m.inherit,on=>ctx.edit(s=>{
      settings(s).inherit=on
    },'commit',{panel:true})),info(m.inherit?'着色和表面效果会修改当前角色材质。':'角色材质编辑和贴图会暂存一边。禁用覆盖即可恢复。'))
  }
  const change=slot=>{
    if(ctx.textureTeeth&&slot!=='Teeth'){ctx.textureTeeth=false;ctx.refreshDental()}
    if(levels.includes(slot)&&m.lod!==slot&&m.enabled){
      ctx.materialKey=slot
      ctx.edit(s=>settings(s).lod=slot,'commit',{panel:true})
    }else setKey(ctx,slot)
  }
  const target=select('材质槽',slotKeys.map(k=>[k,slotTitle[k]+(m.items[k]?' •':'')]),key,change)
  const digest=span('slot-count',count+' / '+slotKeys.length)
  const area=[row('槽位',target),div('slot-meta',span('slot-asset',catalog[key].slot),info(catalog[key].material.split('/').at(-1)))]
  if(catalog[key].levels.length<levels.length){
    area.push(row('预览',select('预览面部材质',levels.map(l=>[l,slotTitle[l]]),m.lod,id=>{
      ctx.edit(s=>settings(s).lod=id,'commit',{panel:true})
    })),info('仅材质层级改变。网格保持在 LOD 0。'))
    if(!catalog[key].levels.includes(m.lod)){
      const preview=catalog[key].levels[0]
      area.push(info('此槽位在所选层级未启用。'),
        button(key.startsWith('Eyelashes')?'预览这些睫毛':'预览此层级',
          ()=>ctx.edit(s=>settings(s).lod=preview,'commit',{panel:true}),'Eye','link'))
    }
    if(key.startsWith('Eyelashes')){
      if(ctx.s.head?.lashes==='none')area.push(info('此角色没有睫毛。请选择一种形状以查看此材质。'),
        button('选择睫毛',()=>{ctx.featureTool='lashes';ctx.switchTab('Face',false,'Features')},'Eye','link'))
    }
  }
  if(key==='Teeth')area.push(toggle('显示牙齿',!!ctx.textureTeeth,on=>{
    ctx.textureTeeth=on;ctx.refreshDental();ctx.focus(on?'mouth':'head')
  }))
  const make=()=>ctx.edit(s=>{
    bind(s,key,localMaterial(key,s.look))
    s.look.shade='studio';settings(s).enabled=true
  },'commit',{panel:true})
  area.push(div('split',item?button('聚焦槽位',()=>ctx.focus(key==='Teeth'?'mouth':key==='Body'?'full':levels.includes(key)?'head':'eyes'),'Focus','secondary small'):
    button('新建材质',make,'Plus','secondary small'),button('导入材质',()=>load(ctx,key),'Upload','secondary small')))
  if(!item)area.push(info('打开 Humanoit 材质 JSON 文件或带标记的 UE 5.9 材质实例 (.uasset)。'))
  if(!item&&Object.hasOwn(surfaces,key)){
    const label=!m.items.EyeShell&&!m.items.LacrimalFluid?'使用 Creator 眼球表面':'使用 Creator '+slotTitle[key]
    area.push(button(label,()=>ctx.task('正在拟合眼球表面…',async()=>{
      const s=ctx.snapshot()
      addEyeSurfaces(s)
      await ctx.replace(s,{id:ctx.saveId,fit:false,keep:true})
      ctx.focus('eyes')
    }),'Eye','link'))
  }
  const root=div('material-slots',options,section(ctx,'分配',area,true,digest))
  if(item)root.append(editInstance(ctx,key,item))
  if(item?.source)root.append(...eyePanel(ctx,key,item),sourcePanel(ctx,key,item))
  if(count){
    const entries=slotKeys.filter(k=>m.items[k]).map(k=>{
      const item=m.items[k],btn=button(slotTitle[k],()=>change(k),'','slot-item')
      const chip=span('slot-sample')
      chip.style.backgroundColor=item.color||'transparent'
      btn.prepend(chip);btn.append(span('',item.name));return btn
    })
    entries.push(button('清空材质槽',()=>ctx.edit(s=>{
      delete s.look.creatorMaterials
      for(const id of materialFiles)delete s.attachments[id]
    },'commit',{panel:true}),'Trash2','link'))
    root.append(section(ctx,'已分配的材质',entries,true))
  }
  return root
}
