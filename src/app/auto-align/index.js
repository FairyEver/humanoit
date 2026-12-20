import {drawingDisplay} from './drawing-display.js'
import {drawingBoard,drawingScopes} from '../reference-data.js'
import {extent} from '../../math/mesh.js'
import {readDrawing,drawingView} from './drawing.js'
import {fitDrawing} from './fit-drawing.js'
import {fitFace} from './fit-face.js'
import {irisPositions,neutralEyes} from './iris-height.js'
import {fitIris} from './fit-iris.js'
import {fitBody} from './fit-body.js'
import {correspondences} from './overlay.js'
import {detect,detectHead,hipCrop} from './detect.js'
import {createView} from './features.js'
import {faceControls,extremityControls} from './controls.js'
import {solve} from './solve.js'
import {isRigged} from '../../rig/schema.js'

const pause=()=>new Promise(resolve=>setTimeout(resolve,0))
const angleNames={Front:'正面',Side:'侧面',Back:'背面',Left:'左侧',Right:'右侧'}
const angleName=a=>angleNames[a]??a
const modeNames={face:'面部',eyes:'眼睛',mouth:'嘴部',hands:'手腕',feet:'脚踝',glutes:'臀部',pose:'姿势',body:'体形',profile:'轮廓',neck:'颈部',drawing:'动漫比例',shape:'造型'}
const modeName=m=>modeNames[m]??m
export async function autoAlign(ctx,pairs,face,scope,onOutline,options={}){
  let visible
  // The outline, when shown, owns the measuring rig until it closes.
  // Failed and cancelled fits have no subsequent consumer.
  function display(){
    visible=drawingDisplay(ctx.body,ctx.s)
    return visible
  }
  function show(views,results,skip){
    if(!onOutline)return
    onOutline(views,results,skip,visible?.dispose)
    visible=null
  }
  try{return await align(ctx,pairs,face,scope,show,display,options)}
  finally{visible?.dispose()}
}

async function align(ctx,pairs,face,scope,onOutline,display,{temporaryPhotos,guard,beforeCommit,onProgress}){
  if(ctx.loading||ctx.pending)return
  if(ctx.motion.active)return ctx.notify('拟合静态姿势前请停止动态播放。',true)
  if(!pairs.length)return ctx.notify('请先添加参考图。')
  const original=ctx.s
  const inspect=scope==='outline'
  // Wizard previews exist only for this fit. Keep the artist's board,
  // camera settings and attachments independent of these measurements.
  const drawing=!temporaryPhotos&&drawingBoard(original,face,ctx.fixed)
  if(drawing&&!inspect&&!drawingScopes.some(([id])=>id===scope))
    return ctx.notify('绘图仅支持“体形 + 姿势”和“仅体形”。如需标志点拟合，请将参考图类型切换为“照片”。',true)
  if(inspect)scope='glutes'
  const facial=['face','shape','eyes','mouth'].includes(scope)
  const local=scope==='hands'||scope==='feet'
  const locked=isRigged(original)
  const skip=[],views=[],results=[]
  let irises
  async function refine(state,placements,info,valid){
    if(!irises)return state
    const front=views.find(v=>v.angle==='Front')
    const camera=placements.find(([key])=>key===front.key)?.[1].camera??(temporaryPhotos?undefined:state.attachments[front.key].camera)
    const fit=await fitIris(ctx,state,irises,camera,valid,progress,original.head)
    if(!fit)return state
    if(fit.result){info.iris=fit.result;info.changed++}
    if(fit.spacing){info.spacing=fit.spacing;info.changed++}
    if(fit.inward)info.inward=fit.inward
    if(fit.motionRejected)info.irisMotionRejected=true
    return fit.state
  }
  let cancel=false,last=0
  function escape(e){
    if(e.key==='Escape'){e.stopImmediatePropagation();cancel=true}
  }
  async function progress(text,force=false){
    guard?.()
    if(force||performance.now()-last>75){
      if(onProgress)await onProgress(text)
      ctx.dom.busy.textContent=text+' · 按 Esc 取消'
      await pause()
      last=performance.now()
    }
    if(cancel||ctx.s!==original)throw new DOMException('Cancelled','AbortError')
  }
  const outcome=await ctx.task('正在检测标志点…',async()=>{
    window.addEventListener('keydown',escape,true)
    let touched=false
    try{
      if(drawing){
        const height=extent(ctx.model.positions)[1]
        const visible=display()
        const lockedViews=original.look.calibrateDrawings===false
        for(const pair of pairs){
          await progress('正在读取'+angleName(pair.angle)+'剪影',true)
          const mask=await readDrawing(pair)
          const camera=pair.item().camera
          const fixed=inspect||lockedViews||!!(camera&&!camera.animeFit)
          views.push(drawingView(ctx.body,pair,mask,height,ctx.stage.figure.group.position,fixed,visible))
        }
        if(inspect)return {inspect:true}
        touched=true
        const fit=await fitDrawing(ctx,ctx.snapshot(),views,scope==='both',progress,visible)
        await progress('正在检查拟合剪影',true)
        if(fit.info)results.push(fit.info)
        return fit
      }
      for(const pair of pairs){
        await progress('正在检测'+angleName(pair.angle)+'标志点',true)
        const image=pair.layer.querySelector('img')
        if(!image.src){
          if(!face&&['both','pose','body','glutes'].includes(scope))
            return {error:angleName(pair.angle)+'参考图不可用。请等待加载完成或替换后再拟合。'}
          skip.push(angleName(pair.angle)+'仍在加载')
          continue
        }
        if(facial&&pair.angle==='Back')continue
        const data=facial&&!face?await detectHead(image,pair.item().flip):await detect(image,face,pair.item().flip)
        if(!face&&pair.angle==='Side'&&['both','pose','body'].includes(scope)&&ctx.body.head&&data.inside){
          // The optional crop comes from the body photo, never the portrait board.
          const crop=await detectHead(image,pair.item().flip,data).catch(()=>null)
          if(crop?.points)data.profile=crop
        }
        if(!face&&pair.angle==='Side'&&['both','body','glutes'].includes(scope)&&ctx.body.engine==='epic'&&data.inside)
          data.hip=hipCrop(image,pair.item().flip,data)
        const view=!data.error&&createView(ctx,pair,data,face,locked&&facial?'photo':scope)
        if(!view){skip.push(angleName(pair.angle)+' · '+(data.error||'可见点过少'));continue}
        if(face&&!locked&&pair.angle==='Front'&&['face','shape','eyes'].includes(scope)&&neutralEyes(original.head))
          irises=irisPositions(data)
        views.push(view)
      }
      if(temporaryPhotos&&!views.some(view=>view.angle==='Front'))
        return {error:'未找到可靠的正面标志点。请检查裁剪范围和主体可见性。'}
      if(!views.length)return {error:(skip.join(' · ')||'请选择正面或侧面照片')+'。请尝试更清晰的裁剪。'}
      if(inspect){
        for(const v of views)v.calibrate(ctx.model)
        return {inspect:true}
      }
      let state=ctx.snapshot()
      const modes=scope==='photo'?[]:local?[scope]:facial?locked?[]:['face']:
        ['pose','body'].filter(k=>(scope==='both'||scope===k)&&(k==='pose'||!ctx.fixed&&!locked))
      touched=true
      const full=modes.includes('body')||modes.includes('pose')
      if(face&&!locked&&['face','shape'].includes(scope)){
        await progress('正在测量面部轮廓',true)
        const fit=await fitFace(ctx,state,views,scope,progress)
        fit.state=await refine(fit.state,fit.placements,fit.info,fit.valid)
        await progress('正在检查面部拟合',true)
        results.push(fit.info)
        return fit
      }
      if(scope==='glutes'){
        if(locked||ctx.fixed||ctx.body.engine!=='epic')return {error:'请选择可编辑的 MetaHuman 体形。'}
        if(!views.some(v=>v.hipFrame))return {error:'请显示已对齐且可见臀部的侧面参考图。'}
        const fit=await fitBody(ctx,state,views,['glutes'],progress)
        if(!fit.results.length)return {unchanged:'臀部未变 · 侧面轮廓没有可靠改善。'}
        results.push(...fit.results)
        return {state:fit.state,placements:[]}
      }
      if(full){
        const fit=await fitBody(ctx,state,views,modes,progress)
        state=fit.state
        results.push(...fit.results)
      }else for(const mode of modes){
        await progress('正在准备'+modeName(mode)+'拟合',true)
        const m=ctx.fitIdentity(false,state)
        const controls=local?extremityControls(state,views,mode):faceControls(ctx,state,m,views,scope)
        const result=await solve(controls,s=>{
          const model=ctx.fitIdentity(false,s)
          return {model,residual:views.flatMap(v=>v.measure(model,mode).residual)}
        },(pass,i,n)=>progress('正在拟合'+modeName(mode)+' · 第 '+(pass+1)+' 轮'+(n?' · '+(i+1)+'/'+n:'')))
        const {changed,start,end,count}=result
        results.push({mode,changed,start,end,count})
        state=result.state
        if(mode==='face')state=await refine(state,[],results.at(-1),controls.valid)
      }
      await progress('正在检查对齐',true)
      const m=ctx.fitIdentity(false,state)
      const placements=views.map(view=>[view.key,{...view.measure(m,'photo').placement,
        ...(view.camera?{camera:view.camera}:{})}])
      return {state,placements}
    }catch(e){
      if(e.name==='AbortError')return {error:'自动对齐已取消。'}
      throw e
    }finally{
      window.removeEventListener('keydown',escape,true)
      // Candidate evaluations share the live rig's mutable buffers.
      if(touched)ctx.draw()
    }
  })
  if(!outcome||original!==ctx.s)return
  if(temporaryPhotos&&outcome.error)throw Error(outcome.error)
  if(outcome.unchanged){ctx.notify(outcome.unchanged);return}
  if(outcome.error){ctx.notify(outcome.error,true);return}
  if(outcome.inspect){
    onOutline?.(views,results,skip)
    return {inspected:true}
  }
  const changed=results.filter(r=>r.changed)
  const body=changed.some(r=>r.mode==='body')
  const {state}=outcome
  const placements=temporaryPhotos?[]:outcome.placements
  const placementChanged=outcome.info?.clearArm||placements.some(([key,placement])=>
    Object.entries(placement).some(([field,value])=>original.attachments[key][field]!==value))
  let applied=false
  if(temporaryPhotos&&!changed.length)return {message:'未发现可靠更改。请检查姿势和标志点。 '+skip.join(' · '),results}
  beforeCommit?.()
  ctx.edit(s=>{
    for(const [key,placement] of placements){
      const ref=s.attachments[key]
      if(outcome.info?.mode==='drawing'&&ref.camera?.animeFit&&!placement.camera)delete ref.camera
      if(outcome.info?.clearArm&&key==='referenceSide')delete ref.armPose
      Object.assign(ref,placement)
    }
    for(const {mode,pitch} of changed){
      if(mode==='drawing'){
        s.detail=state.detail
        s.pose=state.pose
        s.angles=state.angles
        s.digits=state.digits
        if(state.fittedArms)s.fittedArms=true
      }
      if(mode==='face'){
        s.head=state.head
        if(pitch!=null)s.angles=state.angles
      }
      if(mode==='body'){s.targets=state.targets;if(state.fitTargets)s.fitTargets=state.fitTargets}
      if(mode==='glutes'||mode==='profile')s.detail=state.detail
      if(mode==='neck'){s.angles=state.angles;s.detail=state.detail}
      if(mode==='pose'||local){s.pose=state.pose;s.angles=state.angles}
    }
    applied=true
  },'commit',{measure:body,resetFit:true,panel:true})
  if(!applied||original!==ctx.s)return
  for(const view of views){
    const pair=pairs.find(p=>p.key===view.key)
    pair.matches=correspondences(view,pair.item(),face||facial)
  }
  const labels={drawing:'动漫比例',profile:'轮廓',glutes:'臀部',neck:'颈部与肩部',pose:'姿势',body:'体形',face:'面部',hands:'手腕',feet:'脚踝'}
  const detail=(changed.some(r=>r.mode==='neck')?changed:results).map(({mode,changed})=>labels[mode]+(changed?
    ' · '+changed+' 个控件':' 未更改'))
  for(const result of results)if(result.mode==='face'){
    if(result.irisMotionRejected)detail.push('已跳过不安全的眼睛调整 · 请检查眨眼和视线')
    if(result.spacing)detail.push('眼球间距 +'+result.spacing.delta)
    if(result.inward?.some(v=>Math.abs(v)>=.025)){
      const pct=v=>(v>0?'+':'')+(v*100).toFixed(1)+'%'
      detail.push('请检查瞳孔 · 图像左/右内聚与照片相差 '+result.inward.map(pct).join(' / ')+' 眼宽')
    }
    if(!result.changed)continue
    if(result.iris)detail.push('虹膜垂直位置 '+(result.iris.delta>0?'+':'')+result.iris.delta)
    if(result.pitch!=null)detail.push('头部俯仰 '+result.pitch+'°')
    for(const [i,v] of views.entries()){
      if(v.angle==='Front'||result.after?.[i]==null)continue
      detail.push('侧面间隙 '+result.before[i].toFixed(1)+' → '+result.after[i].toFixed(1)+' px')
    }
  }
  if(outcome.info?.registered)detail.push('正面与背面已配准')
  if(outcome.info?.cameras)detail.push('已调整投影')
  if(outcome.info?.sideArms)detail.push('独立侧面手臂姿势')
  if(outcome.info?.clearArm)detail.push('已恢复共享手臂姿势')
  const hips=changed.find(r=>r.mode==='glutes')
  if(hips)detail.push('侧面间隙 '+hips.gapBefore.toFixed(1)+' → '+hips.gapAfter.toFixed(1)+' mm')
  if(scope==='photo')detail.push('仅照片')
  else if(!changed.length&&placementChanged&&!outcome.info?.sideArms&&!outcome.info?.clearArm)detail.push('仅参考图对齐')
  if(scope!=='photo'&&(locked||!face&&ctx.fixed&&!facial))detail.push('身份已锁定')
  for(const v of views)if(v.camera)detail.push(angleName(v.angle)+' 镜头估算 · '+v.camera.focal+' mm')
  if(changed.length||placementChanged)detail.push('撤销可恢复')
  const message=[views.map(v=>angleName(v.angle)).join(' + '),...detail,...skip].join(' · ')
  ctx.notify(message)
  if(!face&&['body','both','glutes','pose'].includes(scope)&&ctx.body.engine==='epic'&&!locked&&!ctx.fixed)
    onOutline?.(views,results,skip)
  return {...(temporaryPhotos&&{message}),views:views.map(v=>({angle:v.angle,marks:v.marks.length,sections:v.spans.length,contour:v.outline?.samples.length})),results}
}
