import {createView} from './features.js'
import {browFrame,traceBrow} from './brow-trace.js'
import {browTarget} from './brow-image.js'
import {searchBrows} from './brow-search.js'
import {createPortraitSampler,evaluatePortrait} from './portrait-sampler.js'

export async function fitBrows(ctx,state,data,progress=async()=>{}){
  const skip=reason=>({state,info:{changed:0,reason}})
  const item=state.attachments?.faceReferenceFront
  if(!item?.height||!data?.photo||!data.points?.[336]||data.crop)return skip('请使用清晰的正面面部参考图。')
  if(state.look.browDensity===0)return skip('眉毛毛发已隐藏。')
  if(Math.abs(item.camera?.yaw||0)>28)return skip('眉毛拟合请使用正面视图。')
  await progress('正在检查可见眉毛边缘…')
  const frame=browFrame(data)
  const {span}=frame
  const traces=[0,1].map(i=>traceBrow(data.photo,frame,i))
  if(!traces.some(t=>t.length>=6))return skip('头发与眼睑之间可见的眉毛过少。')
  const view=createView(ctx,{angle:'Front',key:'faceReferenceFront',item:()=>item},data,true,'face')
  if(!view)return skip('拟合眉毛前请先对齐面部。')
  const model=evaluatePortrait(ctx,state),{rows}=view.landmarks(model)
  const angle=(item.rotation||0)*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle)
  function reference(p){
    const x=(p.x-item.x)/item.height,y=(p.y-item.y)/item.height
    return frame.pixel({x:x*c-y*s,y:y*c+x*s})
  }
  const gaps=rows.map(r=>{
    const [x,y]=reference(r.model),[u,v]=frame.pixel(r.photo)
    return Math.hypot(x-u,y-v)
  }).sort((a,b)=>a-b)
  if(!gaps.length||!Number.isFinite(gaps[gaps.length>>1])||gaps[gaps.length>>1]>.074*span)return skip('拟合眉毛前请先对齐正面面部。')
  const target=browTarget(data.photo,frame,traces)
  if(!target)return skip('没有可靠的可见眉毛像素。请检查对齐与刘海。')
  await progress('正在分离可见眉毛毛发…')
  const sampler=await createPortraitSampler(ctx,state,data)
  try{return await searchBrows(state,sampler,target,progress)}
  finally{sampler.dispose()}
}
