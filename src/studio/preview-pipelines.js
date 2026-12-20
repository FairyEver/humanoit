import {realisticFields,animeFields,percent,toggle,color} from './preview-fields.js'
import {animeMaterials} from './anime-materials.js'

// The viewport remembers two independent choices. 'studio' is the saved
// name of Full. Only Full consults the project's fill render pipeline.
// Each renderer owns its settings schema and projects a temporary look.
function lighting(look,p){
  // Scene remains the light rig for every pipeline. Gains are relative to
  // its authored levels, so a changed mood never compounds an adjustment.
  const settings={...look,realisticShading:p,exposure:(look.exposure??0)+p.exposure}
  for(const id of ['key','fill','ambient','edge']){
    const key=id+'Power'
    settings[key]=(look[key]??100)*p[id]/100
  }
  if(look.rimIndependent)settings.rimPower=(look.rimPower??100)*p.edge/100
  if(p.portrait){
    // Keep the backdrop and the user's gains. A broad directional key
    // works at every body height, including a close crop near the floor.
    settings.keySpot=settings.fillSpot=settings.rimIndependent=false
    settings.keyColor=settings.fillColor=settings.ambientColor=undefined
    settings.keyWarmth=0
  }
  return settings
}

export const fillPipelines=[
  {
    id:'realistic',label:'写实',icon:'Sun',
    description:'预览更改不会影响场景灯光和皮肤设置。',
    preset:{label:'人像研究',settings:{
      portrait:true,microrelief:85,reflections:125,nailWindow:52,contactDetail:80,diffusion:35,deepDiffusion:true
    }},
    fields:realisticFields,
    resolve:lighting,
    preview:({light,figure},look)=>{
      light?.setMood(look.light,look)
      figure?.updateRealisticShading?.(look)
    }
  },{
    id:'anime',label:'动漫',icon:'Brush',
    description:'统一照亮角色、头发和服装。轮廓线与内部细节可分别调整。',
    fields:animeFields,createPass:animeMaterials,
    resolve:(look,p)=>({...look,animeShading:p}),
    preview:({figure},look)=>figure.updateAnimeShading(look)
  }
]

const full={id:'studio',label:'完整',icon:'Sun'}
export const previewModes=[
  full,{
    id:'clay',label:'泥塑',icon:'Box',
    description:'用单一材质检查表面。降低粗糙度可获得更光泽的质感。',
    fields:[percent('roughness','粗糙度',72),color('tint','泥塑颜色','#b8b8b9')],
    resolve:(look,p)=>({...look,clayShading:p}),
    preview:({figure},look)=>figure.updateClayShading(look)
  },{
    id:'wire',label:'线框',icon:'Grid3X3',
    description:'检查网格边线，查看表面如何构建。',
    fields:[percent('opacity','线条不透明度',60),color('color','线条颜色','#26223f'),toggle('xray','显示隐藏边线',false)],
    resolve:(look,p)=>({...look,wireShading:p}),
    preview:({wire},look)=>wire.update(true,look.wireShading)
  },{
    id:'rig',label:'绑定',icon:'Bone',
    description:'调整骨骼叠加显示。姿势编辑保留各自的控制柄。',
    fields:[percent('opacity','叠加不透明度',100),percent('joints','关节大小',100,200,25),
      percent('width','骨骼宽度',100,200,25),toggle('fingers','手指关节',true)],
    resolve:(look,p)=>({...look,rigOverlay:p})
  }
]

// Diagnostic modes can have settings of their own. They are never
// candidates for the fill picker, or vice versa.
const settingsOwners=[...fillPipelines,...previewModes.filter(mode=>mode!==full)]

export const previewMode=look=>previewModes.find(m=>m.id===look.shade)??full
export const fillPipeline=look=>fillPipelines.find(p=>p.id===look.renderStyle)??fillPipelines[0]
export const isFillPipeline=id=>fillPipelines.some(p=>p.id===id)

export function activePipeline(look){
  const mode=previewMode(look)
  return mode===full?fillPipeline(look):mode
}

export function selectPreviewMode(look,id){
  if(previewModes.some(m=>m.id===id))look.shade=id
}

export function selectFillPipeline(look,id){
  if(isFillPipeline(id))look.renderStyle=id
}

export function pipelineValues(p,look={}){
  const data=look.pipelineSettings?.[p.id]
  return Object.fromEntries(p.fields.map(f=>[f.id,data?.[f.id]??f.default]))
}

function valid(field,value){
  if(field.type==='number')return Number.isFinite(value)&&value>=field.min&&value<=field.max
  if(field.type==='color')return typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value)
  return field.type==='boolean'&&typeof value==='boolean'
}

function checked(p,data){
  if(!data||typeof data!=='object'||Array.isArray(data))throw Error('无效的 '+p.label+' 设置')
  const result={}
  for(const [id,value] of Object.entries(data)){
    const field=p.fields.find(f=>f.id===id)
    if(!field||!valid(field,value))throw Error('无效的 '+p.label+' 设置项：'+id)
    if(value!==field.default)result[id]=value
  }
  return result
}

export function setPipelineValues(look,p,data){
  const next={...look.pipelineSettings},settings=checked(p,data)
  if(Object.keys(settings).length)next[p.id]=settings
  else delete next[p.id]
  if(Object.keys(next).length)look.pipelineSettings=next
  else delete look.pipelineSettings
}

export function checkPipelines(look){
  look.shade=previewMode(look).id
  if(look.renderStyle!==undefined)look.renderStyle=fillPipeline(look).id
  const data=look.pipelineSettings
  if(data!==undefined&&(!data||typeof data!=='object'||Array.isArray(data)))throw Error('无效的渲染管线设置')
  delete look.pipelineSettings
  if(look.animeShading!==undefined){
    setPipelineValues(look,fillPipelines.find(p=>p.id==='anime'),look.animeShading)
    delete look.animeShading
  }
  for(const [id,values] of Object.entries(data??{})){
    const p=settingsOwners.find(item=>item.id===id)
    if(!p)throw Error('未知的渲染管线：'+id)
    setPipelineValues(look,p,values)
  }
}

// Both live motion frames and the modal preview read the same projection.
// Drafts never enter the project, attachment store or undo history.
export function resolvePipeline(look,draft){
  const p=activePipeline(look)
  const settings=draft?.id===p.id?draft.settings:pipelineValues(p,look)
  return {id:p.id,settings,look:p.resolve(look,settings),preview:p.preview,createPass:p.createPass}
}
