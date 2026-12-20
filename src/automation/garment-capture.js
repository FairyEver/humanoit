import {Vector3} from 'three'
import {photo} from '../app/photo.js'
import {readyGarmentMaps} from '../clothing/shader.js'
import {captureViews,projectionKey} from './controls.js'
import {CommandError} from './errors.js'
import {versionOf} from './outfit.js'
import {maxEncoded} from './wizard-protocol.js'

// Use the same full-body gate as captureBranch. Project posed joints into
// that view first, then render a smaller frustum, never enlarge its pixels.
const gate={focus:'full',side:'both',width:1024,height:1152}
function areaCrop({camera,model,figure},{area,side}){
  const suffix=side==='left'?'_l':'_r'
  const [joint,height]={
    shoulder:['upperarm'+suffix,.145],cuff:['hand'+suffix,.125],
    wrap:['spine_04',.24],hip:['thigh'+suffix,.19]
  }[area]
  const i=figure.body.jointNames.indexOf(joint)
  if(i<0)throw new CommandError('无法定位请求的关节。请使用 roi 提供裁剪区域。')
  const p=new Vector3().fromArray(model.joints,3*i).applyMatrix4(figure.group.matrixWorld).project(camera)
  const width=height*gate.height/gate.width
  const center=(n,span)=>Math.max(0,Math.min(1-span,n-span/2))
  return {x:center((1+p.x)/2,width),y:center((1-p.y)/2,height),width,height}
}

// Aim the directional key relative to the camera, including in profile.
// Preserve the exposure and illuminate both sweeps with identical power.
// A user's close spot may be aimed somewhere else entirely.
function graze({camera,renderer,light},sign,draw){
  const {key,activeKey}=light
  const position=key.position.clone(),visible=key.visible,intensity=key.intensity,active=activeKey.visible
  const others=[light.hemi,light.activeFill,light.edge,light.back,...light.points]
  const gains=others.map(l=>l.intensity)
  try{
    activeKey.visible=false
    key.visible=true
    key.position.set(sign,.18,.20).applyQuaternion(camera.quaternion)
      .setLength(position.distanceTo(key.target.position)).add(key.target.position)
    key.intensity=Math.max(3.5,intensity)
    others.forEach(l=>l.intensity*=.3)
    renderer.shadowMap.needsUpdate=true
    return draw()
  }finally{
    others.forEach((l,i)=>l.intensity=gains[i])
    key.position.copy(position)
    key.intensity=intensity
    key.visible=visible
    activeKey.visible=active
    renderer.shadowMap.needsUpdate=true
  }
}

// Check direct contribution to this exact tile. A visible flag or a
// projected bounding box can still be entirely behind another layer.
export function contributes(ctx,layer,frame){
  if(!layer.visible)return false
  try{
    layer.visible=false
    const without=photo(ctx)
    const pixels=canvas=>canvas.getContext('2d').getImageData(0,0,frame.width,frame.height).data
    const a=pixels(frame),b=pixels(without)
    let changed=0
    for(let i=0;i<a.length;i+=4){
      if(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])>6&&++changed>=64)return true
    }
    return false
  }finally{layer.visible=true}
}

function renderDetail(ctx,args,layer){
  const {stage}=ctx,{camera,renderer}=stage
  const {id,version,angle,lighting,size,expectedCameraKey}=args
  let result
  captureViews(ctx,{...gate,angle},()=>{
    if(angle==='current'&&camera.isOrthographicCamera)stage.render({studioOnly:true})
    const roi=args.roi??areaCrop(stage,args)
    const w=gate.width*roi.width,h=gate.height*roi.height
    const scale=size/Math.max(w,h)
    const width=Math.round(w*scale),height=Math.round(h*scale)
    const view=camera.view
    try{
      camera.view=null
      camera.setViewOffset(gate.width,gate.height,roi.x*gate.width,roi.y*gate.height,w,h)
      renderer.setDrawingBufferSize(width,height,1)
      const frames=[]
      const draw=()=>{
        const frame=photo(ctx)
        if(!frames.length&&!contributes(ctx,layer,frame))
          throw new CommandError('所选服装在此裁剪区域中不可见。请检查图层、遮挡和取景。')
        return frame
      }
      if(lighting!=='grazing')frames.push(draw())
      if(lighting!=='current')frames.push(graze(stage,-1,draw))
      if(lighting==='sweep')frames.push(graze(stage,1,draw))
      const cameraKey=projectionKey(camera,width,height)
      if(expectedCameraKey&&cameraKey!==expectedCameraKey)
        throw new CommandError('相机已更改。请检查完整视图和裁剪区域。')
      result={id,version,angle,lighting,roi,width,height,cameraKey,frames}
    }finally{
      camera.view=view
      camera.updateProjectionMatrix()
    }
  })
  return result
}

function compose(frames,{width,height,roi,lighting,angle},reference,referenceRoi=roi){
  if(!reference&&frames.length===1)return frames[0]
  const columns=reference?2:3,bar=38
  const canvas=document.createElement('canvas')
  canvas.width=columns*width
  canvas.height=Math.ceil((frames.length+Number(!!reference))/columns)*(height+bar)
  const g=canvas.getContext('2d',{alpha:false})
  g.fillStyle='#1b1e22'
  g.fillRect(0,0,canvas.width,canvas.height)
  g.fillStyle='#eff1f3'
  g.textAlign='center'
  g.font='600 18px system-ui, sans-serif'
  g.imageSmoothingQuality='high'
  if(reference){
    const r=referenceRoi,w=r.width*reference.width,h=r.height*reference.height
    const scale=Math.min(width/w,height/h)
    g.fillText(angle==='left'?'已批准左侧轮廓':'已批准正面',width/2,26,width)
    g.drawImage(reference,r.x*reference.width,r.y*reference.height,w,h,
      (width-w*scale)/2,bar+(height-h*scale)/2,w*scale,h*scale)
  }
  for(const [i,frame] of frames.entries()){
    const index=i+Number(!!reference),x=index%columns*width,y=Math.floor(index/columns)*(height+bar)
    const label=lighting==='sweep'?['当前光照','左侧掠射光','右侧掠射光'][i]:'拟合结果'
    g.fillText(label,x+width/2,y+26,width)
    g.drawImage(frame,x,y+bar)
  }
  return canvas
}

export async function captureGarmentDetail(ctx,args,{signal,guard,progress},referenceFile){
  const {id,version,wizard}=args
  const {origin,s,model,stage}=ctx,edit=ctx.undo?.at(-1)
  function check(){
    signal.throwIfAborted()
    guard()
    if(ctx.origin!==origin||ctx.s!==s||ctx.model!==model||ctx.stage!==stage||ctx.undo?.at(-1)!==edit||
      !stage?.model||versionOf(ctx)!==version)
      throw new CommandError('角色或穿搭已更改。请重新读取 humanoit_list_outfit。')
    if(!s.wardrobe?.items.some(item=>item.id===id&&item.visible)||s.look.clothing===false)
      throw new CommandError('请从 humanoit_list_outfit 中选择可见的穿着图层。')
    if(ctx.view.spin||ctx.motion?.active||ctx.motion?.dynamic||ctx.motion?.loading||ctx.motion?.baking||
      ctx.footLift?.active||ctx.clothing?.pattern||
      ctx.dom?.references?.active||stage.cropGate||stage.reference)
      throw new CommandError('请停止播放和旋转，并退出 Pattern、References、对比和自定义相机限制。')
    if(ctx.clothing?.overlay&&ctx.clothing.overlay!=='none'||['rig','clay','wire'].includes(stage.pipeline?.id))
      throw new CommandError('请先使用完整着色并禁用诊断覆盖层。')
  }
  check()
  if(wizard&&!referenceFile)throw new CommandError('缺少已批准的着装视图。')
  progress('正在准备服装细节…')
  try{
    await Promise.all([stage.figure.surface.library.ready(),readyGarmentMaps(stage.figure.group)])
  }catch{
    check()
    throw new CommandError('拍摄细节前请检查皮肤和服装贴图。')
  }
  check()
  const reference=referenceFile?await createImageBitmap(referenceFile):null
  try{
    check()
    const layer=stage.figure.group.children.find(g=>g.visible&&g.userData.ultrahumanGarment?.id===id)
    if(!layer)throw new CommandError('请等待穿着图层完成贴合。')
    const {frames,...result}=renderDetail(ctx,args,layer)
    check()
    const canvas=compose(frames,result,reference,wizard?.referenceRoi)
    const data=canvas.toDataURL('image/png').split(',')[1]
    if(!data||data.length>(wizard?maxEncoded:24*1024*1024-4096))
      throw new CommandError('细节 PNG 过大。请尝试更小的尺寸。')
    return {...result,image:{mimeType:'image/png',data}}
  }finally{reference?.close()}
}

export async function run(ctx,name,args,options){
  if(args.wizard){
    const {wizardCommand}=await import('../wizard/controller.js')
    options.guard()
    return wizardCommand(name,args,options.signal,ctx,options)
  }
  return captureGarmentDetail(ctx,args,options)
}
