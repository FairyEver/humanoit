import {sourceFootDetail,footFields,toeToneIds,toeJointIds} from '../extremities/foot-detail.js'
import {attr,div,button,info,slider,section,pressed,tool,titleRow,toggle} from './ui.js'

// Keep the side-specific trunk and junction offsets when applying a look.
// These are local material and relief settings, independent of body skin tone.
export const veinLooks=[
  {label:'Swept',values:{veins:116,width:95,pattern:33,branches:72,veinRelief:131,veinColor:70}},
  {label:'Outer',values:{veins:98,width:87,pattern:67,branches:61,veinRelief:118,veinColor:65}},
  {label:'Fine',values:{veins:62,width:67,pattern:100,branches:92,veinRelief:64,veinColor:72}}
]
export const surfaceLooks=[
  {label:'Defined',values:{
    tendon:130,tendonFlex:96,muscle:50,bone:109,achilles:94,
    ...veinLooks[0].values,
    lightness:-39,saturation:-30,warmth:62,tipWarmth:15,knuckleWarmth:24,soleWarmth:8,pigment:84,
    wrinkles:96,roughness:64,pressure:84,recovery:.8
  }},
  {label:'Soft',values:{
    tendon:47,tendonFlex:72,muscle:74,bone:43,achilles:48,
    veins:38,width:78,pattern:67,branches:58,veinRelief:41,veinColor:71,
    lightness:9,saturation:-42,warmth:32,tipWarmth:8,knuckleWarmth:-12,soleWarmth:-20,pigment:46,
    wrinkles:61,roughness:56,pressure:69,recovery:.6
  }},
  {label:'Warm',values:{
    tendon:50,tendonFlex:81,muscle:90,bone:46,achilles:52,
    veins:27,width:84,pattern:100,branches:64,veinRelief:39,veinColor:54,
    lightness:-13,saturation:-18,warmth:70,tipWarmth:36,knuckleWarmth:18,soleWarmth:42,pigment:65,
    wrinkles:78,roughness:73,pressure:99,recovery:.88
  }}
]
const descriptions=[
  '肌腱明显、静脉凸起，色彩细腻',
  '轮廓柔和、血管隐约，趾关节更浅',
  '轮廓柔和，趾尖与足底带暖意'
]
const lookLabel={Swept:'斜向',Outer:'外侧',Fine:'纤细',Defined:'清晰',Soft:'柔和',Warm:'温暖'}
const groupLabel={
  'Veins':'静脉',
  'Tendons and contours':'肌腱与轮廓',
  'Skin tone and texture':'肤色与纹理',
  'Toe skin':'脚趾皮肤',
  'Toe joint detail':'趾关节细节',
  'Pressure response':'压力响应'
}
const toeZh={'Big toe':'大脚趾','Second toe':'第二趾','Third toe':'第三趾','Fourth toe':'第四趾','Little toe':'小趾'}
const fieldLabel={
  'Extensor tendons':'伸肌腱','Tendon response':'肌腱响应','Muscle fullness':'肌肉饱满度','Bone definition':'骨骼轮廓',
  'Soft tissue depth':'软组织厚度','Achilles tendon':'跟腱','Tendon reach':'肌腱延伸','Tendon lightness':'肌腱亮度',
  'Outer ridge':'外侧脊线','Outer ankle channel':'外踝沟','Toe tip smoothing':'趾尖平滑','Fine tendon relief':'细肌腱起伏',
  'Light through raised skin':'隆起皮肤透光','Ankle hollow':'踝窝','Ankle ridge':'踝脊','Inner instep warmth':'足背内侧暖度',
  'Outer forefoot warmth':'前足外侧暖度','Dorsal veins':'足背静脉','Vein width':'静脉宽度','Trunk offset':'主干偏移',
  'Branch junction':'分支交汇','Vein slant':'静脉倾斜','Shallow branches':'浅表分支','Vein layout':'静脉分布',
  'Fine branches':'细小分支','Vein relief':'静脉起伏','Vein color':'静脉颜色','Foot lightness':'足部明度',
  'Foot saturation':'足部饱和度','Tone blend height':'色调混合高度','Toe and heel warmth':'脚趾与脚跟暖度',
  'Toe tips':'趾尖','Toe knuckles':'趾关节','Nail folds':'甲襞','Sole warmth':'足底暖度','Nail fold occlusion':'甲襞遮蔽',
  'Shadows between toes':'趾缝阴影','Toe shadow reach':'趾部阴影范围','Fitted complexion':'拟合肤色',
  'Pigment variation':'色素变化','Matte finish':'哑光质感','Matte toes':'哑光脚趾','Rosy instep':'足背红润',
  'Flexion lines':'屈曲纹','Local roughness':'局部粗糙度','Pressure response':'压力响应','Recovery time':'恢复时间'
}
function footFieldLabel(label){
  if(fieldLabel[label])return fieldLabel[label]
  const toe=label.match(/^(Big toe|Second toe|Third toe|Fourth toe|Little toe) (lightness|warmth|pad lightness|joint relief)$/)
  if(toe){
    const part={'lightness':'明度','warmth':'暖度','pad lightness':'趾垫明度','joint relief':'关节起伏'}[toe[2]]
    return toeZh[toe[1]]+part
  }
  return label
}
const groups=[
  ['Veins',['veins','pattern','branches','width','veinRelief','veinColor','branchRelief','trunk','trunkSlant','arch']],
  ['Tendons and contours',['tendon','tendonFlex','toeExtensors','fineRelief','tendonLight','crestLight','outerSweep','lateralChannel','ankleHollow','ankleRidge','muscle','bone','cushion','achilles','tipSmoothness']],
  ['Skin tone and texture',['studySkin','lightness','saturation','toneHeight','rose','warmth','tipWarmth','knuckleWarmth','cuticleWarmth','nailOcclusion','toeOcclusion','toeShadowRange','medialWarmth','outerFlush','soleWarmth','pigment','wrinkles','roughness','matte']],
  ['Toe skin',['toeMatte',...toeToneIds]],
  ['Toe joint detail',toeJointIds],
  ['Pressure response',['pressure','recovery']]
]
const sides=ctx=>ctx.side==='both'?['left','right']:[ctx.side]
function apply(s,side,settings){
  if(settings){
    s.look.footDetail??={}
    s.look.footDetail[side]={...settings}
  }else if(s.look.footDetail){
    delete s.look.footDetail[side]
    if(!Object.keys(s.look.footDetail).length)delete s.look.footDetail
  }
}
export function resetFootSurface(ctx,s){
  for(const side of sides(ctx))apply(s,side,ctx.origin.state.look.footDetail?.[side])
}
export function copyFootSurface(s,from,to){
  apply(s,to,s.look.footDetail?.[from])
}
export function applyFootLook(s,side,values){
  apply(s,side,{...sourceFootDetail[side],...values})
  s.look.shade='studio'
}
export function applyVeinLook(s,side,values){
  if(!s.look.footDetail?.[side])applyFootLook(s,side)
  Object.assign(s.look.footDetail[side],values)
  s.look.shade='studio'
}
export function footDetailPanel(ctx){
  const active=sides(ctx)
  const get=(s,side,id)=>s.look.footDetail?.[side]?.[id]??sourceFootDetail[side][id]
  const enabled=toggle('细致皮肤',false,on=>ctx.edit(s=>{
    for(const side of active){
      if(!on)apply(s,side,null)
      else if(!s.look.footDetail?.[side])applyFootLook(s,side)
    }
  }))
  const check=enabled.querySelector('input')
  const reset=tool('RotateCcw','重置足部表面',()=>ctx.edit(s=>resetFootSurface(ctx,s)),'reset-section')
  const looks=surfaceLooks.map(({label,values},i)=>button(lookLabel[label]??label,()=>ctx.edit(s=>{
    for(const side of active)applyFootLook(s,side,values)
  }),'','chip',descriptions[i]))
  const layouts=veinLooks.map(({label,values})=>button(lookLabel[label]??label,()=>ctx.edit(s=>{
    for(const side of active)applyVeinLook(s,side,values)
  }),'','chip','仅应用静脉设置'))
  const top=div('pad stack',titleRow('足部表面',div('split',enabled,reset)),
    attr(div('chip-grid',looks),{role:'group','aria-label':'足部表面外观'}))
  ctx.watch(()=>{
    const on=active.filter(side=>ctx.s.look.footDetail?.[side])
    check.checked=on.length===active.length
    check.indeterminate=on.length>0&&!check.checked
    for(const [i,{values}] of veinLooks.entries()){
      pressed(layouts[i],check.checked&&active.every(side=>Object.entries(values).every(([id,v])=>get(ctx.s,side,id)===v)))
    }
    for(const [i,{values}] of surfaceLooks.entries()){
      pressed(looks[i],check.checked&&active.every(side=>footFields.every(({id})=>
        get(ctx.s,side,id)===(values[id]??sourceFootDetail[side][id]))))
    }
  })
  function control(c){
    const label=footFieldLabel(c.label)
    const row=slider(ctx,{...c,label},()=>get(ctx.s,active[0],c.id),(value,phase)=>ctx.edit(s=>{
      for(const side of active){
        if(!s.look.footDetail?.[side])applyFootLook(s,side)
        s.look.footDetail[side][c.id]=value
      }
      s.look.shade='studio'
    },phase),{
      aria:'足部表面 '+label,
      saved:s=>active.map(side=>get(s,side,c.id)),
      restore:base=>ctx.edit(s=>{
        for(const side of active)if(s.look.footDetail?.[side])s.look.footDetail[side][c.id]=get(base,side,c.id)
      })
    })
    row.dataset.search='Foot surface '+c.label
    return row
  }
  const fields=new Map(footFields.map(c=>[c.id,c]))
  const sections=groups.map(([label,ids])=>{
    const rows=ids.map(id=>control(fields.get(id)))
    if(label==='Veins')rows.unshift(
      attr(div('chip-grid',layouts),{role:'group','aria-label':'静脉样式'}),
      info('这些设置仅改变静脉。调整起伏控制凸起轮廓，调整颜色控制皮下色调。'))
    if(label==='Toe skin')rows.unshift(info('逐个调整各脚趾相对于足部的肤色。这些颜色会跟随皮肤变化，不改变不透明甲油。'))
    if(label==='Skin tone and texture')rows.unshift(info('暖度负值会使所选区域更苍白。'))
    return section(ctx,groupLabel[label]??label,rows,false,null,'Foot surface')
  })
  return div('foot-surface',top,sections)
}
