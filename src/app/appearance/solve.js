import {fitLight} from './fit-light.js'
import {fitCheeks} from './cheeks.js'
import {fitBrows} from '../auto-align/fit-brows.js'
import {isRigged} from '../../rig/schema.js'
import {Color} from 'three'
import {projection,probe} from './projection.js'
import {detect} from '../auto-align/detect.js'
import {checkedMakeup} from '../../portrait/makeup.js'
import {prepareMakeup} from '../../portrait/makeup-material.js'
import {lashSettings} from '../../portrait/head-properties.js'
import {paintEye} from '../../portrait/eye-settings.js'
import {clamp,middle,measure,patch,readAtlas,sample,transfer} from './transfer.js'

const layerNames={light:'光照',cheeks:'脸颊',brows:'眉毛',skin:'皮肤'}
const layerName=k=>layerNames[k]??k
const hex=rgb=>'#'+rgb.map(x=>Math.round(clamp(x,0,255)).toString(16).padStart(2,'0')).join('')
const avg=(a,b,t=.5)=>a.map((n,i)=>n*(1-t)+b[i]*t)
const adjusted=(color,goal,current,gain)=>hex(goal.map((v,i)=>
  parseInt(color.slice(i*2+1,i*2+3),16)+clamp((v-current[i])*gain,-48,48)))
function eyeColor(data,toPixel){
  const colors=[]
  for(const id of [468,473]){
    if(!data.points[id+4])continue
    const [x,y]=toPixel(data.points[id]),[a,b]=toPixel(data.points[id+1])
    const radius=Math.hypot(x-a,y-b)
    if(radius<4)continue
    for(let j=0;j<40;j++){
      const angle=2*Math.PI*j/40
      const c=sample(data.photo,x+Math.cos(angle)*radius*.67,y+Math.sin(angle)*radius*.67)
      if(c&&c[1]>20&&c[1]<165)colors.push(c)
    }
  }
  if(colors.length<16)return
  const iris=middle(colors),gray=(iris[0]+iris[1]+iris[2])/3
  return hex(iris.map(v=>gray*1.69+(v-gray)*3.35))
}
function estimate(look,atlas,goal,data,toPixel,skinOnly){
  const {faceMap,contrast,shine}=transfer(atlas,goal.cheek)
  const skin=avg(goal.chin,goal.jaw,.33)
  const texture=clamp((contrast-.009)*18),oil=clamp((shine-.04)*6)
  const redness=clamp((skin[1]/skin[0]-goal.cheek[1]/goal.cheek[0])*7+.2)
  const under=clamp((goal.cheek[1]-goal.under[1])/Math.max(30,goal.cheek[1])+.08)
  const pct=n=>Math.round(100*clamp(n))
  const result={...look,shade:'studio',skinSource:'studio',skin:hex(skin.map((x,i)=>x+[10,12,10][i])),
    skinMelanin:0,skinWarmth:0,skinOlive:0,skinPheo:18,skinSaturation:100,
    skinFlush:pct(.23+.24*redness),skinEye:pct(.21+under),skinSun:35,
    skinFreckles:4,skinSpots:2,skinMottle:32,skinClusters:pct(texture*.24),
    faceMap,skinMapDepth:102,skinMapRed:72,skinMapSheen:74,skinMapWarm:67,skinMapNose:123,skinMapCheek:115,skinMapOuter:70,
    skinGrain:pct(.34+texture*.79),skinTexture:pct(.56+.4*texture),skinCrevice:pct(.5+.36*texture),skinNormal:pct(.55+.37*texture),
    skinPoreZone:pct(.16+.52*texture),skinCheekOil:pct(.12+oil*.56),skinOilBreak:pct(.24+texture*.59),
    skinRoughness:pct(.58-.12*oil),skinOil:pct(.19+.21*oil),skinZone:pct(.22+.2*oil),skinSpecular:pct(.30+.2*oil),
    ...(skinOnly||look.lipMap?{}:{lipColor:hex(goal.lip.map((x,i)=>x-[28,25,30][i])),lipTint:65,lipFine:76,lipGradient:21,
    lipBounce:55,lipGloss:pct(.45+.34*oil),lipFeather:66,lipCorners:65})}
  // Keep the original eyes, lashes and makeup during every trial render.
  // Reverting them only after the fit changes the shadows it optimizes.
  if(skinOnly)return result
  const eyes=middle(patch(atlas,[34,11,15,6]),.16)
  const line=clamp((goal.cheek[1]-eyes[1])/Math.max(30,goal.cheek[1]))
  result.creatorLashes=lashSettings({...look.creatorLashes,bEnableGrooms:true,Melanin:.35+.56*line,
    UpperLength:.52+.42*line,LowerLength:.58+.42*line,Curl:.54+.37*line,Fan:.54+.31*line,FibreWidth:.56+.44*line})
  const iris=eyeColor(data,toPixel)
  if(iris){
    result.eyeSource='studio'
    // paintEye removes per-eye overrides. Keep the comparison baseline intact.
    if(look.eyeSides)result.eyeSides=structuredClone(look.eyeSides)
    for(const [k,v] of Object.entries({eyeColor:iris,eyeRing:69,eyeWetness:70,eyeIrisDepth:60,eyeFibres:74}))
      paintEye(result,'both',k,v)
  }
  const make=checkedMakeup(look.creatorMakeup)
  make.Eyes={...make.Eyes,Type:line>.55?'SoftSmokey':line>.3?'ThinLiner':'None',
    PrimaryColor:[...new Color(hex(eyes.map(c=>c*.63))).toArray(),1],
    SecondaryColor:[.011,.005,.004,1],Opacity:.13+.43*line,Edge:.42,SecondaryStrength:.73}
  result.creatorMakeup=make
  return result
}
const weights={cheek:3,chin:1.8,jaw:1,lip:2,under:1,bridge:.5}
function loss(goal,m,keepLips){
  let error=0,total=0
  for(const [k,w] of Object.entries(weights)){
    if(keepLips&&k==='lip')continue
    for(let i=0;i<3;i++)error+=w*Math.abs(goal[k][i]-m[k][i])
    total+=3*w
  }
  return error/total
}
function refine(look,goal,m,gain,keepLips){
  const target=avg(avg(goal.chin,goal.jaw,.65),goal.cheek,.45),current=avg(avg(m.chin,m.jaw,.65),m.cheek,.45)
  const offset=(m.cheek[1]-current[1])-(goal.cheek[1]-target[1])
  const set=(v,delta)=>Math.round(clamp(v+gain*delta,0,100))
  return {...look,skin:adjusted(look.skin,target,current,.96*gain),
    skinSun:set(look.skinSun,offset*3.5),
    skinFlush:set(look.skinFlush,((m.cheek[1]-m.cheek[0])-(goal.cheek[1]-goal.cheek[0]))*1.35),
    skinEye:set(look.skinEye,((m.under[1]-m.cheek[1])-(goal.under[1]-goal.cheek[1]))*2),
    ...(keepLips?{}:{lipColor:adjusted(look.lipColor,goal.lip,m.lip,1.48*gain)})}
}
export async function fitColors(ctx,state,pair,data,step,skinOnly){
  const model=ctx.fitIdentity(false,state)
  let test
  try{
    const {uv,toPixel}=projection(ctx,pair,data,model)
    const atlas=readAtlas(uv,data.photo),goal=measure(atlas)
    if(goal.cheek[0]<15||goal.cheek[1]<10||goal.chin[0]<15)throw Error('请使用更亮且脸颊和下巴可见的正面照片。')
    await step('正在分离色素与高光')
    const base=state.look
    const keepLips=skinOnly||!!base.lipMap
    let look=estimate(base,atlas,goal,data,toPixel,skinOnly)
    await prepareMakeup(look.creatorMakeup)
    await step('正在测量摄影棚渲染')
    test=probe(ctx,pair.item(),uv)
    const initial=test.read({...base,shade:'studio'},model)
    if(initial.cheek.every(v=>v<12)||initial.chin.every(v=>v<12))
      throw Error('无法测量皮肤。请检查“工作室”光照与贴图。')
    const start=loss(goal,initial,keepLips)
    let best={error:Infinity}
    for(let pass=0;pass<5;pass++){
      await step((keepLips?'正在匹配皮肤 · ':'正在匹配皮肤与嘴唇 · ')+(pass+1)+' / 5')
      const measured=test.read(look,model),error=loss(goal,measured,keepLips)
      if(error<best.error)best={look,measured,error}
      look=refine(best.look,goal,best.measured,pass<2?1:.55,keepLips)
    }
    await step('正在检查外观')
    const improved=best.error<start
    return {state:improved?{...state,look:best.look}:state,info:{
      changed:improved?1:0,start,end:improved?best.error:start,goal,initial,measured:improved?best.measured:initial,
      reason:improved?undefined:'颜色拟合没有改善。'}}
  }finally{test?.dispose()}
}

// Work on a single detached identity. Reproject color after tissue fitting
// so a stored freckle stays on its final patch of skin. Commit only once.
export async function solveAppearance(ctx,pair,mode='skin'){
  if(ctx.loading||ctx.pending)return
  if(!pair.item())return ctx.notify('请先添加正面面部参考图。',true)
  if(ctx.motion.active||ctx.comparing)return ctx.notify('请先停止播放并关闭对比。',true)
  const original=ctx.s
  const colors=mode==='skin'||mode==='complexion'
  if(!colors&&!['cheeks','brows','light','lighting','all'].includes(mode))throw Error('未知的外观图层。')
  if(!colors&&(isRigged(original)||!original.head))
    return ctx.notify('身份已锁定。请选择“仅皮肤”以拟合颜色。',true)
  let cancelled=false
  const cancel=e=>{if(e.key==='Escape'){e.stopImmediatePropagation();cancelled=true}}
  const step=async label=>{
    ctx.dom.busy.textContent=label+' · 按 Esc 取消'
    await new Promise(r=>setTimeout(r,16))
    if(cancelled||ctx.s!==original)throw new DOMException('Cancelled','AbortError')
  }
  const fit=await ctx.task('正在读取正面参考图…',async()=>{
    window.addEventListener('keydown',cancel,true)
    try{
      const data=await detect(pair.layer.querySelector('img'),true,pair.item().flip)
      if(data.error)throw Error(data.error)
      await step('正在投影拟合后的面部')
      let state=ctx.snapshot()
      const info={}
      async function apply(key,promise){
        const result=await promise
        info[key]=result.info
        if(result.info.changed)state=result.state
      }
      if(mode==='light'||mode==='lighting')await apply('light',fitLight(ctx,state,pair,data,step,mode==='lighting'))
      if(mode==='all'||mode==='cheeks'){
        const {uv}=projection(ctx,pair,data,ctx.fitIdentity(false,state))
        const test=probe(ctx,pair.item(),uv)
        try{await apply('cheeks',fitCheeks(ctx,state,readAtlas(uv,data.photo),test,step))}
        finally{test.dispose()}
      }
      if(mode==='all'||colors)await apply('skin',fitColors(ctx,state,pair,data,step,mode==='complexion'))
      // Evaluate strand contrast against the actual fitted skin.
      if(mode==='all'||mode==='brows')await apply('brows',fitBrows(ctx,state,data,step))
      await step('正在检查拟合图层')
      return {state,info}
    }catch(e){
      if(e.name==='AbortError')return {cancelled:true}
      throw e
    }finally{
      window.removeEventListener('keydown',cancel,true)
      ctx.draw()
      ctx.stage.render()
    }
  })
  if(!fit||original!==ctx.s)return
  if(fit.cancelled)return ctx.notify('外观求解已取消。')
  const {state,info}=fit
  const changes=Object.entries(info).filter(([,result])=>result.changed)
  if(changes.length){
    ctx.edit(s=>{
      if(info.cheeks?.changed||info.brows?.changed||mode==='light'&&info.light?.changed)s.head=state.head
      if(info.skin?.changed||info.brows?.changed||info.light?.changed)s.look=state.look
    },'commit',{panel:true})
    if(original!==ctx.s)return
    const unchanged=Object.keys(info).filter(k=>!info[k].changed)
    ctx.notify('已拟合 '+changes.map(([key])=>layerName(key)).join('、')+(unchanged.length?' · 未更改 '+unchanged.map(layerName).join('、'):'')+' · 撤销可恢复')
  }else ctx.notify(Object.values(info).map(i=>i.reason).filter(Boolean).join(' ')||'没有可靠改善。')
  return {...info.skin,layers:info}
}
