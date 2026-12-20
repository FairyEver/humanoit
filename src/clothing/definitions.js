import {nightPresets} from '../content/night.js'
import silver from '../content/silver-jewelry.json' with {type:'json'}
import {accessoryPackage} from '../content/accessories.js'

// Built-ins are shared by the inspector, wardrobe reader and motion workers.
// Keep constructors and mutable state out of these declarations.
const knitRegions=Object.freeze(['whole','leg','heel','toe'])
const none=Object.freeze([])

// Preserve the template IDs used by projects from before package support.
export const includedAccessories=accessoryPackage(silver)
export const jewelry=Object.fromEntries(includedAccessories.designs.map(d=>[d.id,d]))
// The tailored NeDO solver samples sewn panel grids and their attached
// trim. Only pass types for which that transfer has been authored.
export const usesPulloverGrid=type=>type==='knitCrew'||type==='hoodie'
export const isPullover=type=>type==='sweater'||usesPulloverGrid(type)
const jewelryNames={diamondCuff:'钻石脚链',railCuff:'轨道脚链',silverStack:'四环叠戴',silverRing:'银色戒环'}
const hasCjk=text=>/[一-鿿]/.test(text??'')
export const accessoryName=design=>hasCjk(design.name)?design.name:jewelryNames[design.id]??design.name
const nightNames={
  motoJacket:'黑曜机车夹克',knitCrew:'宽松针织衫',plaidMini:'花灰格纹短裙',checkShirt:'梅子色法兰绒衬衫',
  slipDress:'蕾丝吊带连衣裙',hoodie:'水洗连帽卫衣',cutoff:'牛仔毛边短裤',longTee:'黑色长袖上装',
  plaidDress:'手帕摆连衣裙',meshTop:'网纱长袖上装',tourTee:'巡演 T 恤',laceTie:'碎花系结上衣',
  cargo:'工装牛仔裤',boots:'系带短靴',buckles:'双搭扣短靴',strider:'马具带长靴',highTops:'帆布高帮鞋',
  beanie:'罗纹针织帽',glasses:'黑色镜框',choker:'环形颈链',velvetBand:'丝绒颈链',pendant:'垂坠吊坠',
  crossChain:'十字链条项链',lockChain:'挂锁项链',hipChain:'链条腰链',eyeletBelt:'孔眼腰带'
}
const nightTemplates=nightPresets.filter(({id,type})=>id===type).map(({type,name,slot})=>{
  const coverage=slot==='top'||slot==='base'?'meshTop':slot==='bottom'?'meshShorts':slot==='dress'?'dress':undefined
  const cut=isPullover(type)?{fitted:true}:{stretchFit:true}
  return [type,{name:hasCjk(name)?name:nightNames[type]??name,slot,coverage,surface:'tailored',...cut,fabric:'woven'}]
})
export const templates={
  ...Object.fromEntries(nightTemplates),
  // Project geometry is loaded from wardrobe data, never a library card.
  projectShoes:{name:'项目鞋履',slot:'feet',surface:'tailored',stretchFit:true,fabric:'leather',geometry:true},
  projectProp:{name:'项目对象',slot:'object',surface:'tailored',stretchFit:true,fabric:'woven',geometry:true},
  accessory:{name:'配饰',surface:'jewelry',fabric:'woven'},
  ...Object.fromEntries(Object.entries(jewelry).map(([key,design])=>[key,{...design,name:accessoryName(design),surface:'jewelry',fabric:'woven'}])),
  sandTop:{name:'沙色短款上衣',fabric:'jersey',surface:'tailored',stretchFit:true,coverage:'meshTop'},
  sandShorts:{name:'沙色运动短裤',fabric:'jersey',surface:'tailored',stretchFit:true,coverage:'meshShorts'},
  stocking:{name:'薄透丝袜',fabric:'hosiery',surface:'fitted',side:'both',coverage:'fittedStockings',
    contact:'band',damage:knitRegions},
  ribbon:{name:'缎带',fabric:'satin',surface:'fitted',side:'left',contact:'band',slide:true},
  skirt:{name:'伞裙',fabric:'woven',surface:'loose',color:'#49465a'},
  shirt:{name:'无袖上装',fabric:'jersey',surface:'loose',color:'#c0b2a5'},
  dress:{name:'连衣裙',fabric:'satin',surface:'loose',color:'#703e53'},
  sweater:{name:'翻领毛衣',fabric:'wool',surface:'tailored',fitted:true,coverage:'meshTop'},
  jacket:{name:'缎带夹克',fabric:'woven',surface:'tailored',fitted:true,coverage:'meshTop'},
  suntunic:{name:'日芒束腰长衫',fabric:'satin',surface:'couture',draped:true,contact:'belt'},
  sunveil:{name:'红宝石面纱与披肩',fabric:'satin',surface:'couture',draped:true},
  custom:{name:'新版型',fabric:'woven',surface:'loose'}
}

export const damageHold=Object.freeze({
  key:'hold',label:'保持时间',type:'number',unit:'s',min:.1,max:10,step:.05,default:1
})

function definition(item){
  if(item&&Object.hasOwn(templates,item.type))return templates[item.type]
}

// Couture owns its cut. Other garments with an authored pattern use the loose solver.
export function surfaceFamily(item){
  const family=definition(item)?.surface
  return item?.pattern&&family!=='couture'?'loose':family
}

const closedShoes=new Set(['boots','buckles','strider','highTops'])
export function underLayer(look,items){
  // Preview frames can reuse the last rendered appearance.
  if(look.hairCover||look.closedFootwear||look.meshTop||look.meshShorts){
    look={...look}
    delete look.hairCover
    delete look.closedFootwear
    delete look.meshTop
    delete look.meshShorts
  }
  if(look.clothing===false)return look
  const flags={meshTop:false,meshShorts:false,fittedStockings:false}
  for(const item of items){
    if(!item.visible)continue
    if((closedShoes.has(item.type)||item.type==='projectShoes'&&item.geometry?.closed)&&item.regions?.whole&&
       Object.values(item.regions).every(r=>r.material?.opacity===1))flags.closedFootwear=true
    if(item.type==='beanie')flags.hairCover=item.regions?.whole?.fit
    const template=definition(item)
    // A sewn layer might be an apron, a collar or an entire dress. Only
    // suppress a half of the Studio one-piece when explicitly replaced.
    if(template?.surface==='loose'&&item.pattern){
      if(item.baseCoverage==='top'||item.baseCoverage==='both')flags.meshTop=true
      if(item.baseCoverage==='bottom'||item.baseCoverage==='both')flags.meshShorts=true
    }
    const key=template?.coverage
    if(key==='dress')flags.meshTop=flags.meshShorts=true
    else if(key)flags[key]=true
  }
  if(!flags.meshTop&&!flags.meshShorts&&!flags.fittedStockings&&!flags.hairCover&&!flags.closedFootwear)return look
  return {...look,...flags,stockings:flags.fittedStockings?0:look.stockings}
}

export function contactRegion(item){
  if(surfaceFamily(item)==='loose')return 'whole'
  const key=definition(item)?.contact
  if(key==='band'&&item.side==='both'&&item.regions?.band?.fit?.highTop)return
  return key
}

export function supportsContact(item,region){
  return !!region&&region===contactRegion(item)
}

export function damageRegions(item){
  return definition(item)?.damage??none
}

// Eligibility describes the cut. Gesture state, visibility, local damage
// switches and open holes are checked by the live tools at the actual hit.
export function supportsTool(item,tool,region='whole'){
  const template=definition(item)
  if(!template||item.regions&&!Object.hasOwn(item.regions,region))return false
  if(template.surface==='jewelry')return tool==='select'
  switch(tool){
    case 'select':case 'pull':case 'pin':return true
    case 'slide':return !!template.slide
    case 'tear':case 'repair':return damageRegions(item).includes(region)
    default:return false
  }
}

// A base and its outer piece can be dressed in either order. Retain hidden
// alternatives and their edits instead of deleting the displaced layers.
const legacySlots={sandTop:'top',sweater:'top',jacket:'top',skirt:'bottom',sandShorts:'bottom'}
export const garmentSlot=type=>templates[type]?.slot??legacySlots[type]
export const isTop=item=>['top','base'].includes(garmentSlot(item.type))
export function conflicts(a,b){
  if(!templates[a]?.slot&&!templates[b]?.slot)return false
  const x=garmentSlot(a),y=garmentSlot(b)
  if(!x||!y||x==='object'||y==='object')return false
  if(x===y)return true
  if(x==='dress'||y==='dress'){
    const other=x==='dress'?y:x
    return other==='top'||other==='bottom'||other==='base'&&![a,b].includes('plaidDress')
  }
  if(x==='base'||y==='base')return (x==='top'||y==='top')&&![a,b].includes('tourTee')
  return false
}
