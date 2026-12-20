import {createPortraitSampler} from '../auto-align/portrait-sampler.js'
import {motionGuard,protectedPoints,displaced} from '../../precision/solve/parameters.js'
import {moods,defaultKeyElevation} from '../../studio/rig-light.js'
import {projection} from './projection.js'
import {lightTarget,searchLight} from './photometry.js'

export async function fitLight(ctx,state,pair,data,progress,lightingOnly=false){
  if(state.look.shade!=='studio')throw Error('请选择“工作室”着色以拟合光照与曲率。')
  const item=pair.item()
  if(Math.abs(item.camera?.yaw||0)>14)throw Error('请使用两侧脸颊均可见的正面肖像。')
  const base=ctx.fitIdentity(false,state)
  const {toPixel}=projection(ctx,pair,data,base)
  const [a,b,chin]=[33,263,152].map(i=>toPixel(data.points[i]))
  const target=lightTarget(data.photo,...(a[0]>b[0]?[b,a]:[a,b]),chin)
  if(!target)throw Error('请使用更大且无遮挡的正面肖像。')
  const rig=ctx.body.head,pins=protectedPoints(rig,state.head),anchor=base.head.anchor.slice()
  const safe=!lightingOnly&&motionGuard(rig,ctx.body,state.head,true)
  const valid=head=>{
    const p=ctx.fitIdentity(false,{...state,head}).head.anchor
    return !pins.some(id=>displaced(anchor,p,id))&&safe(head)
  }
  const sampler=await createPortraitSampler(ctx,state,data)
  try{
    const read=async s=>target.score(await sampler.render(s,{hideHair:true}))
    const rigs=lightingOnly?Object.entries(moods).map(([light,mood])=>({
      light,lightAngle:0,keyElevation:mood.elevation??defaultKeyElevation,
      keyPower:100,ambientPower:100,fillPower:100,edgePower:100,keyShadow:76
    })):[]
    return await searchLight(state,read,valid,progress,moods[state.look.light]?.elevation??defaultKeyElevation,lightingOnly,rigs)
  }finally{sampler.dispose()}
}
