import {appearanceControls} from './complexion.js'
import {checkedPair,creatorEyesOn,eyePresetFile,readEyePreset} from './creator-eyes.js'

const extra=[
  ['eyeInnerColor','内圈颜色','#c5843e'],['eyeInnerMix','内圈色素',0],
  ['eyeFibres','放射纤维',50],['eyeFractal','分形细节',50],
  ['eyeCrypts','隐窝深度',50],['eyeFurrows','收缩沟',50],
  ['eyeRelief','表面起伏',50],['eyeRotation','虹膜旋转',0,360],
  ['eyeSeed','图案种子',0,99999]
].map(([id,label,value,max=100])=>({id,label,default:value,min:0,max,step:1}))
export const eyeFields=Object.fromEntries([...appearanceControls.filter(c=>c.group==='Eyes'),...extra].map(c=>[c.id,c]))
export const eyeKeys=[...Object.keys(eyeFields),'eyeSides','eyeSource','creatorEyes']
export const opticalKeys=['eyeIrisDepth','eyeWetness']
export const eyeLook=(look,side)=>look.eyeSides?.[side]?{...look,...look.eyeSides[side]}:look

// Legacy projects keep the shared fields at the top level. Painting both
// sides clears only the edited override, retaining other asymmetric features.
export function paintEye(look,side,id,value){
  if(side==='both'){
    look[id]=value
    for(const values of Object.values(look.eyeSides||{}))delete values[id]
  }else{
    const sides=look.eyeSides??={}
    const values=sides[side]??={}
    values[id]=value
  }
}

function checkedFields(obj,keys){
  if(!obj||typeof obj!=='object'||Array.isArray(obj))throw Error('无效的眼部设置')
  const result={}
  for(const id of keys){
    const value=obj[id],c=eyeFields[id]
    if(typeof c.default==='string'?!/^#[a-f\d]{6}$/i.test(value):!Number.isFinite(value)||value<c.min||value>c.max)
      throw Error('无效的眼部设置项 · '+c.label)
    result[id]=value
  }
  return result
}
export function checkedSides(sides){
  return Object.fromEntries(Object.entries(sides).map(([side,values])=>{
    if(!['left','right'].includes(side))throw Error('无效的眼侧')
    return [side,checkedFields(values,Object.keys(eyeFields).filter(id=>Object.hasOwn(values,id)))]
  }))
}

const proceduralFormat='humanoit.procedural-eyes/1'
export function materialPreset(look,name){
  const creator=creatorEyesOn(look)
  const keys=creator?opticalKeys:Object.keys(eyeFields)
  const fields=side=>{
    const values=eyeLook(look,side)
    return Object.fromEntries(keys.map(id=>[id,values[id]??eyeFields[id].default]))
  }
  const base=creator?eyePresetFile(look.creatorEyes,name):{format:proceduralFormat,name:name.slice(0,72)}
  return {...base,left:fields('left'),right:fields('right')}
}
export function readMaterialPreset(input){
  const item=typeof input==='string'?JSON.parse(input):input
  const studio=[proceduralFormat,'ultrahuman.procedural-eyes/1'].includes(item?.format)
  if(typeof item?.name!=='string')throw Error('请选择眼部设置 JSON 文件。')
  const base=studio?{format:proceduralFormat,name:item.name.slice(0,72)}:readEyePreset(item)
  if(!studio&&!item.left&&!item.right)return base
  const keys=studio?Object.keys(eyeFields):opticalKeys
  return {...base,left:checkedFields(item.left,keys),right:checkedFields(item.right,keys)}
}
export function applyMaterialPreset(look,preset){
  look.eyeSource=preset.eyes?'creator':'studio'
  if(preset.eyes)look.creatorEyes=checkedPair(preset.eyes)
  for(const [id,value] of Object.entries(preset.left||{})){
    paintEye(look,'both',id,value)
    if(value!==preset.right[id])paintEye(look,'right',id,preset.right[id])
  }
}
