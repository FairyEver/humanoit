import {handFields,sourceHandDetail} from '../extremities/hand-detail.js'
import {div,slider,section,tool,titleRow,toggle} from './ui.js'

const sides=ctx=>ctx.side==='both'?['left','right']:[ctx.side]
function setHand(state,side,detail){
  if(detail){
    state.look.handDetail??={}
    state.look.handDetail[side]={...detail}
  }else if(state.look.handDetail){
    delete state.look.handDetail[side]
    if(!Object.keys(state.look.handDetail).length)delete state.look.handDetail
  }
}
export function resetHandSurface(ctx,state){
  for(const side of sides(ctx))setHand(state,side,ctx.origin.state.look.handDetail?.[side])
}
export function copyHandSurface(state,from,to){
  setHand(state,to,state.look.handDetail?.[from])
}

const groups=[
  ['Knuckles and tendons',['knuckle','ridge','distalRidge','knuckleSheen','knuckleLight','knuckleContrast','blanch',
    'tendon','tendonFlex','cushion','tendonLight']],
  ['Skin tone and texture',['lightness','saturation','cool','pigment','backWarmth','mcpWarmth','pipWarmth','dipWarmth','tipWarmth',
    'cuticleWarmth','thumbWarmth','thumbLight','thumbContrast','webFlush','webScatter','wrinkles','roughness']],
  ['Veins',['veinColor','veinRelief','veinWidth','veinPattern','veinSweep']]
]
const byId=new Map(handFields.map(c=>[c.id,c]))
const groupLabel={'Knuckles and tendons':'指关节与肌腱','Skin tone and texture':'肤色与纹理','Veins':'静脉'}
const fieldLabel={
  'Extensor tendons':'伸肌腱','Tendon response':'肌腱响应','Knuckle contours':'指关节轮廓','Soft tissue depth':'软组织厚度',
  'Finger joint relief':'手指关节起伏','End joint relief':'末端关节起伏','Tendon lightness':'肌腱亮度','Knuckle sheen':'指关节光泽',
  'Knuckle lightness':'指关节亮度','Knuckle contrast':'指关节对比度','Pale knuckle crests':'指关节脊泛白','Vein color':'静脉颜色',
  'Vein relief':'静脉起伏','Vein width':'静脉宽度','Vein layout':'静脉分布','Vein sweep':'静脉走向','Hand lightness':'手部明度',
  'Hand saturation':'手部饱和度','Cool undertone':'冷调底色','Pigment variation':'色素变化','Back of hand warmth':'手背暖度',
  'Base knuckles':'掌指关节','Middle joints':'中关节','End joints':'末端关节','Fingertips':'指尖','Thumb pad warmth':'拇指垫暖度',
  'Thumb lightness':'拇指明度','Thumb pad contrast':'拇指垫对比度','Thumb web flush':'虎口红润','Finger web translucency':'指蹼透光',
  'Nail folds':'甲襞','Joint creases':'关节皱纹','Surface roughness':'表面粗糙度'
}
const zhLabel=s=>fieldLabel[s]??s

export function handDetailPanel(ctx){
  const active=sides(ctx)
  const read=(s,side,id)=>s.look.handDetail?.[side]?.[id]??sourceHandDetail[side][id]
  function enable(s,side){
    if(!s.look.handDetail?.[side])setHand(s,side,sourceHandDetail[side])
    s.look.shade='studio'
  }
  const toggleDetail=toggle('细致皮肤',false,on=>ctx.edit(s=>{
    for(const side of active)if(on)enable(s,side)
    else setHand(s,side,null)
  }))
  const check=toggleDetail.querySelector('input')
  ctx.watch(()=>{
    const on=active.filter(side=>ctx.s.look.handDetail?.[side]).length
    check.checked=on===active.length
    check.indeterminate=on>0&&!check.checked
  })
  const reset=tool('RotateCcw','重置手部表面',()=>ctx.edit(s=>resetHandSurface(ctx,s)),'reset-section')
  const heading=div('pad',titleRow('手部表面',div('split',toggleDetail,reset)))
  function control(id){
    const c=byId.get(id),label=zhLabel(c.label)
    const el=slider(ctx,{...c,label},()=>read(ctx.s,active[0],id),(v,phase)=>ctx.edit(s=>{
      for(const side of active){
        enable(s,side)
        s.look.handDetail[side][id]=v
      }
    },phase),{
      aria:'手部表面 '+label,
      saved:s=>active.map(side=>read(s,side,id)),
      restore:base=>ctx.edit(s=>{
        for(const side of active)if(s.look.handDetail?.[side])s.look.handDetail[side][id]=read(base,side,id)
      })
    })
    el.dataset.search='Hand surface '+c.label
    return el
  }
  return div('hand-surface',heading,groups.map(([name,ids])=>section(ctx,groupLabel[name]??name,ids.map(control),false,null,'Hand surface')))
}
