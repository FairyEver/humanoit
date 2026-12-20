import {Vector2} from 'three'
import {photo} from '../app/photo.js'
import {pickFaceVertex} from '../app/face-brush.js'
import {applyFaceRelax,createFaceRelax} from '../app/face-relax.js'
import {measureExtremity} from '../extremities/measure.js'
import {measurementReport} from '../app/measurement-report.js'
import {controlCatalog,listControls,setControls} from './controls-catalog.js'
import {readPreview,setPreview} from './preview.js'
import {CommandError} from './errors.js'

// A brush point uses the very same projection and framing as its PNG.
// Run the callback synchronously so no intermediate view is exposed.
export function captureViews(ctx,{width,height,angle,focus,side},visit){
  const {stage,view}=ctx,{camera,renderer}=stage
  if(ctx.dom?.references?.active)throw new CommandError('请先退出参考板再拍摄角色。')
  const current=angle==='current',spin=view.spin,aspect=camera.aspect
  if(current&&(spin||ctx.motion?.active))
    throw new CommandError('拍摄当前相机前请先暂停运动和转台。')
  const saved=current?null:view.save()
  const before=renderer.getSize(new Vector2()),ratio=renderer.getPixelRatio()
  try{
    const angles=angle==='triptych'?['front','threeQuarter','left']:[angle]
    const tile=Math.floor(width/angles.length)
    renderer.setDrawingBufferSize(tile,height,1)
    camera.aspect=tile/height
    camera.updateProjectionMatrix()
    for(const [i,direction] of angles.entries()){
      if(!current)view.focus(focus,direction==='45'?'front':direction,false,side)
      if(direction==='45'){
        camera.position.sub(stage.orbit.target).applyAxisAngle(camera.up,Math.PI/4).add(stage.orbit.target)
        stage.orbit.update()
      }
      camera.updateMatrixWorld()
      visit(i,angles.length)
    }
  }finally{
    renderer.setDrawingBufferSize(before.x,before.y,ratio)
    camera.aspect=aspect
    camera.updateProjectionMatrix()
    if(current)stage.render()
    else{
      view.restore(saved)
      if(spin)view.turntable()
    }
  }
}

export async function checkGarmentMotion(ctx,{version,angle},guard,progress){
  // Only garment commands need the wardrobe's private material tables.
  const {versionOf}=await import('./outfit.js')
  guard()
  const {s,origin,model,motion}=ctx
  const items=s.wardrobe?.items.filter(item=>item.visible&&item.pattern)??[]
  if(s.engine!=='epic'||s.look.clothing===false||!items.length)throw new CommandError('测试运动前请先显示缝合服装。')
  if(ctx.clothing.pattern||ctx.footLift?.active||ctx.dom.references.active||motion.active||motion.dynamic||
    motion.loading||motion.baking||!['Body','Clothing'].includes(ctx.tab))
    throw new CommandError('请停止播放，退出 Pattern 和 References，然后打开 Body 或 Clothing。')
  const valid=()=>{
    guard()
    if(s!==ctx.s||origin!==ctx.origin||model!==ctx.model)throw new CommandError('角色已更改。请检查当前贴合。')
  }
  const check=()=>{
    valid()
    if(versionOf(ctx)!==version)throw new CommandError('穿搭已更改。请重新读取 humanoit_list_outfit。')
  }
  check()
  const layers=items.map(({id,pattern})=>{
    const edges=pattern.panels.flatMap(panel=>panel.points)
    return {id,edges:edges.length,pinnedEdges:edges.filter(p=>p.pin).length,pointPins:pattern.pins.length}
  })
  const times=[0,1.4,3.6],width=512,height=832
  const canvas=document.createElement('canvas')
  canvas.width=times.length*width
  canvas.height=height
  const g=canvas.getContext('2d')
  progress('正在 Dynamic 中检查组装后的服装…')
  const result=await motion.reviewGarments(times,valid,i=>{
    check()
    captureViews(ctx,{width,height,angle,focus:'full',side:'both'},()=>g.drawImage(photo(ctx),i*width,0,width,height))
  })
  if(!result?.backend)throw new CommandError('动态审核被中断或不可用。请检查编辑器和本地服装求解器。')
  check()
  return {...result,version,times,angle,layers,image:{mimeType:'image/png',data:canvas.toDataURL('image/png').split(',')[1]}}
}

export function projectionKey(camera,width,height){
  const values=[...camera.matrixWorld.elements,...camera.projectionMatrix.elements]
  return [width,height,...values.map(v=>Number(v.toPrecision(10)))].join(',')
}

export function capture(ctx,args,verify){
  const {width,height}=args
  let canvas,cameraKey
  captureViews(ctx,args,(i,n)=>{
    const frame=photo(ctx)
    verify?.(frame)
    if(args.angle==='current'){
      // The stage updates orthographic extents during rendering.
      cameraKey=projectionKey(ctx.stage.camera,width,height)
    }
    if(n===1)canvas=frame
    else{
      if(!canvas){
        canvas=document.createElement('canvas')
        canvas.width=width
        canvas.height=height
      }
      const x=Math.round(i*width/n)
      const end=Math.round((i+1)*width/n)
      canvas.getContext('2d').drawImage(frame,x,0,end-x,height)
    }
  })
  const data=canvas.toDataURL('image/png').split(',')[1]
  if(!data)throw new CommandError('PNG 拍摄失败。请尝试更小的尺寸。')
  return {...args,...(cameraKey&&{cameraKey}),image:{mimeType:'image/png',data}}
}

// Share the Measure panel's neutral sections without exposing attachments,
// vertex indices or the cached geometry to the client.
function extremityReport({s,body,model},{area,side}){
  if(s.engine!=='epic'||!model?.restPositions||!model.restJoints||!model.restRotations)
    throw new CommandError('手部和足部测量需要已加载的 MetaHuman 身体。')
  const report=measureExtremity(body,model,area==='hands'?'Hands':'Feet',side)
  return {
    area,side,space:'rest',unit:'mm',
    overall:report.overall.map(({id,label,mm,control})=>({
      id,label,mm,controlId:control?'digits.'+side+'.'+control.id:null
    })),
    digits:report.rows.map(({id,label,segments,metrics,pipToShaft})=>({
      id,label,segmentsMm:segments,lengthMm:metrics.Length.mm,widthMm:metrics.Width.mm,depthMm:metrics.Depth.mm,
      pipWidthMm:metrics.PipWidth?.mm??null,midShaftWidthMm:metrics.MidShaftWidth?.mm??null,pipToShaft:pipToShaft??null
    }))
  }
}

function checkFace(ctx){
  if(ctx.s.engine!=='epic'||!ctx.body?.head||!ctx.model?.head)throw new CommandError('请选择已贴合面部的角色。')
  if(ctx.s.rig)throw new CommandError('平滑面部前请先移除动画绑定。')
  if(ctx.motion?.active)throw new CommandError('平滑面部前请先停止运动播放。')
  if(ctx.dom?.references?.active||ctx.fullImage)throw new CommandError('平滑面部前请返回角色视图。')
}

async function smoothFace(ctx,args,guard){
  const {point,expectedVertex,radiusMm:radius,strength,mirror,mode,passes,preview}=args
  let {vertex}=args
  checkFace(ctx)
  if(point){
    await ctx.body.head.enablePicking()
    guard()
    checkFace(ctx)
    captureViews(ctx,point,()=>{
      vertex=pickFaceVertex(ctx,{x:point.x*2-1,y:1-point.y*2})
    })
    if(vertex==null)throw new CommandError('请在 head、mouth 或 eyes 拍摄图像中的裸露皮肤上选择一个可见点。')
    if(expectedVertex!==undefined&&vertex!==expectedVertex)
      throw new CommandError('该点不再拾取预期顶点。请重新拍摄并预览面部。')
  }
  const stroke=createFaceRelax(ctx,{radius,strength,mirror,mode:mode==='restore'?'Restore':'Smooth'})
  if(!stroke.canDab(vertex))throw new CommandError('请选择远离受保护区域的可编辑面部顶点。')
  const result=stroke.dab(vertex,passes)
  const report={vertex,count:result?.count??0,peakMm:result?.peakMm??0,applied:false}
  if(preview||!result)return report

  guard()
  const state=ctx.s,before=state.head.localSmoothing
  ctx.edit(s=>applyFaceRelax(s,result),'commit',{panel:true})
  if(ctx.s!==state||state.head.localSmoothing===before)
    throw new CommandError('编辑器拒绝了此笔刷编辑。请检查面部和当前约束。')
  return {...report,applied:true}
}

export function run(ctx,name,args,{signal,progress,guard=()=>signal.throwIfAborted()}){
  signal.throwIfAborted()
  switch(name){
    case 'humanoit_get_preview':return readPreview(ctx)
    case 'humanoit_set_preview':return setPreview(ctx,args)
    case 'humanoit_list_controls':return listControls(controlCatalog(ctx),args)
    case 'humanoit_set_controls':
      progress('正在更新角色…')
      return setControls(ctx,args.changes)
    case 'humanoit_measurements':return measurementReport(ctx)
    case 'humanoit_measure_extremity':return extremityReport(ctx,args)
    case 'humanoit_smooth_face':
      progress(args.preview?'正在预览面部笔刷…':'正在应用面部笔刷…')
      return smoothFace(ctx,args,guard)
    case 'humanoit_check_garment_motion':
      if(args.wizard)return import('../wizard/controller.js').then(({wizardCommand})=>
        wizardCommand(name,args,signal,ctx,{signal,progress,guard}))
      return checkGarmentMotion(ctx,args,guard,progress)
    case 'humanoit_capture':
      progress('正在渲染视口…')
      return capture(ctx,args)
    default:throw new CommandError('未知控件操作。')
  }
}
