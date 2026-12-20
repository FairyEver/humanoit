import {inspectSewing} from './sewing.js'
import {preparePattern,readPattern} from './pattern.js'
import {addGarmentPreset,garmentPresets} from '../clothing/atelier.js'
import {surfaceFamily,templates,underLayer} from '../clothing/definitions.js'
import {editRegion,moveGarment,packWardrobe,patternPhysicalRanges,removeGarment,setBaseCoverage} from '../clothing/wardrobe.js'
import {materialControls} from '../clothing/shader-settings.js'
import {CommandError} from './errors.js'

const presets=garmentPresets.map(({id,type,name})=>({id,type,name}))
const versions=new WeakMap()

// Keep only the latest comparison in the editor. Never return a serialized
// wardrobe to a client: it can include private maps, patterns and baked data.
export function versionOf(ctx){
  const {wardrobe,look:{clothing,shade,skirt,stockings}}=ctx.s
  const snapshot=JSON.stringify([packWardrobe(wardrobe),clothing,shade,skirt,stockings])
  const prev=versions.get(ctx.s)
  if(prev?.snapshot===snapshot)return prev.version
  const version=crypto.randomUUID()
  versions.set(ctx.s,{snapshot,version})
  return version
}

export function outfit(ctx){
  const items=ctx.s.wardrobe?.items??[]
  const look=underLayer(ctx.s.look,items)
  return {version:versionOf(ctx),clothing:ctx.s.look.clothing!==false,
    studioBase:{top:!look.meshTop,bottom:!look.meshShorts},
    layers:items.map(item=>({
      id:item.id,type:item.type,visible:item.visible,color:item.regions.whole.material.color,
      ...(item.pattern&&{baseCoverage:item.baseCoverage??'none'}),
      regions:Object.keys(item.regions),preset:item.preset,fitStatus:ctx.clothing?.restStatus?.(item.id)
    }))}
}

// Match the cut-specific limits of the Fit inspector. Only fields already
// present on the selected region are editable.
function fitRanges(item,region){
  const {type}=item
  if(surfaceFamily(item)==='jewelry')return {
    height:[0,100],scale:[40,150],thickness:[.5,4,'mm'],roundness:[0,100],
    clearance:[0,5,'mm'],bandShadow:[0,100],inclination:[-15,15,'°'],turn:[-180,180,'°']
  }
  if(templates[type].slot)return {
    ease:type==='cargo'?[-8,36]:[-5,16],height:[0,100],length:type==='cargo'?[62,108]:[85,115],
    scale:[85,115],tilt:[-18,18,'°'],clearance:[0,5,'mm'],offset:[0,type==='lockChain'?50:14,'mm'],
    thickness:[.5,4,'mm'],roundness:[0,100],turn:[-180,180,'°'],stretch:[80,120],fine:true
  }
  if(type==='sandTop'||type==='sandShorts')return {
    whole:{ease:[-4,18],offset:[3,14,'mm'],length:type==='sandTop'?[80,115]:[92,130]},
    sleeves:{ease:[-5,25],length:[75,103]},cuffs:{length:[50,150]},waistband:{height:[0,100]}
  }[region]
  if(type==='jacket'||type==='sweater')return {
    whole:{ease:[-5,30],offset:[1,22,'mm'],length:[80,115]},sleeves:{ease:[-5,30],length:[70,110]},
    cuffs:{length:[50,150]},neckline:{tilt:[-2,18,'°'],height:[55,100]},collar:{height:[30,100]},
    bow:{scale:[40,155]},backTie:{scale:[40,155]}
  }[region]
  if(item.pattern&&region==='whole')return {autoSize:true,ease:[-50,100],length:[25,250],offset:[0,50,'mm']}
  if(type==='ribbon'||type==='stocking')return {
    whole:{offset:[.25,5,'mm'],stretch:[25,200]},
    band:type==='ribbon'?{height:[0,100],tilt:[-18,18,'°']}:{highTop:true,height:[0,140],tilt:[-18,18,'°']},
    bow:{scale:[20,220],turn:[-180,180,'°'],fan:true}
  }[region]
}

function details(item,region){
  if(!Object.hasOwn(item.regions,region))throw new CommandError('请从 humanoit_list_outfit 中选择区域。')
  const {fit,material,physical}=item.regions[region]
  const controls=[]
  for(const [key,range] of Object.entries(fitRanges(item,region)??{})){
    if(!Object.hasOwn(fit,key))continue
    const control={group:'fit',key,value:fit[key]}
    if(range!==true){
      const [min,max,unit='%']=range
      Object.assign(control,{min,max,unit})
    }
    controls.push(control)
  }
  if(item.pattern){
    for(const [key,[min,max]] of Object.entries(patternPhysicalRanges)){
      controls.push({group:'physical',key,value:physical[key],min,max,unit:key==='weight'?'g/m²':'%'})
    }
  }
  for(const {fields} of materialControls(material.shader,material.knitVersion)){
    for(const {key,type,min,max,unit} of fields){
      if(type==='texture'||!Object.hasOwn(material,key))continue
      if(surfaceFamily(item)==='jewelry'&&!['color','roughness','metalness'].includes(key))continue
      controls.push({group:'material',key,value:material[key],min,max,unit})
    }
  }
  return {id:item.id,region,shader:surfaceFamily(item)==='jewelry'?undefined:material.shader,controls}
}

function validate(item,{region,shader,changes,index,visible,baseCoverage},count){
  if(!shader&&!baseCoverage&&index===undefined&&visible===undefined&&!changes.length)
    throw new CommandError('请指定更改、基础覆盖、可见性或图层索引。')
  if(baseCoverage&&(!item.pattern||region!=='whole'))throw new CommandError('请在整层缝合服装上设置基础覆盖。')
  if(index>=count)throw new CommandError('请选择现有的图层索引。')
  if(shader){
    if(surfaceFamily(item)==='jewelry')throw new CommandError('此配饰使用固定金属表面。')
    if(!Object.hasOwn(item.regions,region))throw new CommandError('请从 humanoit_list_outfit 中选择区域。')
    // Validate a combined edit against the new shader before touching the worn layer.
    const target={...item.regions[region]}
    item={...item,regions:{[region]:target}}
    editRegion(item,region,'material','shader',shader)
  }
  const available=details(item,region).controls
  const seen=new Set()
  for(const {group,key,value} of changes){
    const field=available.find(c=>c.group===group&&c.key===key)
    if(!field||seen.has(field)||typeof field.value!==typeof value||value<field.min||value>field.max)
      throw new CommandError('请使用 humanoit_list_outfit 中唯一且类型和范围有效的控件。')
    seen.add(field)
  }
}

export function run(ctx,name,args){
  const {s,clothing}=ctx
  if(s.engine!=='epic')throw new CommandError('请选择 MetaHuman 角色以编辑穿搭。')
  const items=s.wardrobe?.items??[]
  const item=items.find(i=>i.id===args.id)
  if(args.id&&!item)throw new CommandError('未知的穿着图层。请重新读取 humanoit_list_outfit。')
  if(name==='humanoit_inspect_sewing')return inspectSewing(item,versionOf(ctx))
  if(name==='humanoit_read_pattern')return readPattern(item,args,versionOf(ctx))
  if(name==='humanoit_list_outfit'){
    if(args.region&&!item)throw new CommandError('检查区域前请先选择穿着图层 id。')
    return {...outfit(ctx),presets,details:item&&details(item,args.region??'whole')}
  }
  if(args.version!==versionOf(ctx))throw new CommandError('穿搭已更改。请重新读取 humanoit_list_outfit。')
  if(ctx.motion?.active||ctx.motion?.dynamic||clothing?.pattern)
    throw new CommandError('编辑穿搭前请停止运动并退出 Pattern。')
  let pattern
  if(name==='humanoit_set_pattern'){
    if(!item&&items.length>=32)throw new CommandError('穿搭已有 32 个图层。')
    pattern=preparePattern(s.wardrobe,item,args)
    if(args.preview)return {version:args.version,id:item?.id,applied:false,vertices:pattern.vertices,triangles:pattern.triangles,meshBudget:pattern.meshBudget}
  }else if(name==='humanoit_wear_garment'){
    if(!presets.some(p=>p.id===args.preset))throw new CommandError('请从 humanoit_list_outfit 中选择预设。')
    if(items.length>=32)throw new CommandError('穿搭已有 32 个图层。')
  }else if(name==='humanoit_adjust_garment')validate(item,args,items.length)
  else if(name!=='humanoit_remove_garment')throw new CommandError('未知的穿搭命令。')

  let added,restore,applied=false
  ctx.edit(state=>{
    if(pattern){
      const {staged,proposal}=pattern
      state.wardrobe=proposal
      if(!item){
        state.look.clothing=true
        state.look.shade='studio'
        if(staged.type==='skirt'||staged.type==='dress')state.look.skirt=false
      }
      if(ctx.tab==='Clothing'&&proposal.selected===staged.id)clothing.showOutfit()
    }else if(name==='humanoit_wear_garment'){
      added=addGarmentPreset(state,args.preset).id
      if(ctx.tab==='Clothing')clothing.showOutfit()
    }else if(name==='humanoit_remove_garment'){
      removeGarment(state.wardrobe,item.id)
      restore=clothing?.clearTests?.(item.id)
      if(clothing)clothing.draftSelection=null
    }else{
      if(args.shader)editRegion(item,args.region,'material','shader',args.shader)
      for(const {group,key,value} of args.changes)editRegion(item,args.region,group,key,value)
      if(args.index!==undefined)moveGarment(state.wardrobe,item.id,args.index)
      if(args.baseCoverage!==undefined)setBaseCoverage(item,args.baseCoverage)
      if(args.visible!==undefined)item.visible=args.visible
      if(args.visible)Object.assign(state.look,{clothing:true,shade:'studio'})
    }
    applied=true
  },'commit',{panel:true})
  if(!applied||ctx.s!==s||pattern&&s.wardrobe!==pattern.proposal){
    restore?.()
    throw new CommandError('编辑器拒绝了此穿搭编辑。请检查当前项目。')
  }
  if(pattern)return {version:versionOf(ctx),id:pattern.staged.id,applied:true,vertices:pattern.vertices,triangles:pattern.triangles,meshBudget:pattern.meshBudget}
  const result=outfit(ctx)
  if(added)result.added=added
  if(name==='humanoit_adjust_garment')result.details=details(item,args.region)
  return result
}
