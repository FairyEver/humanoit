import {fitPhoto} from '../lips/panel.js'
import {drawMatches} from './auto-align/overlay.js'
import {referenceOutline} from './reference-outline.js'
import {referenceCrop} from './reference-focus.js'
import {createReferenceArmView,referenceArmPose,sideArmPoseAvailable} from './reference-arm-pose.js'
import {poseGizmo,posing} from './pose-gizmo.js'
import {isRigged} from '../rig/schema.js'
import {Vector3,Vector4} from 'three'
import {cameraForReference,cameraMatch} from './reference-camera.js'
import {attr,button,choose,clamp,div,h,pressed,readFile,span,tool,$} from './ui.js'
import {landmarks} from '../precision/balance/geometry.js'
import {angles,drawingBoard,drawingReferences,drawingScopes,faceAngles,faceFrame,facePlacement,photoRotation,registerFace,cameraDefaults,registration,slot} from './reference-data.js'
import {stepper} from './nixie/stepper.js'
import {readProject,projectTypes} from './storage.js'
import {referenceImage,cropReference} from './reference-images.js'
import './reference-board.css'

const angleNames={Front:'正面',Side:'侧面',Back:'背面',Left:'左侧',Right:'右侧',Both:'双侧',All:'全部'}
const angleName=a=>angleNames[a]??a
const initialView=()=>({zoom:1,x:0,y:0})
const range=(name,min,max,value)=>attr(h('input'),{type:'range','aria-label':name,min,max,value})


export function referenceBoard(ctx,stage,viewport,mount){
  let active=false,focus=null,matching=false,align=false,marks=null,guides=true,fade=0,gridFade=0
  let face=false,profile='Left',split=true,pairs=[],tabs
  const visiblePairs=()=>{
    if(focus)return [focus]
    return face?pairs.filter(p=>p.angle==='Front'||p.angle===profile):pairs
  }
  const frameHeight=()=>face?faceFrame:bodyHeight()
  const navigation=div('ref-angles')
  let keepSet=false,poseCell,poseBounds
  const editingPose=()=>!face&&posing(ctx)&&!matching&&!align&&!marks&&!ctx.fullImage
  const layout=choose('面部对比',[['Split','分屏'],['Overlay','叠加']],'Split',id=>{
    split=id==='Split'
    setFade(split?0:50);refresh()
  },'ref-layout')
  const grid=div('ref-grid')
  viewport.append(grid)
  const changeSet=tool('ScanFace','在体形与面部参考图之间切换',()=>{
    switchSet(!face)
    refresh()
    frameRegion(ctx.crop,ctx.eyeSelection||'both')
  })
  const guide=tool('Ruler','显示对齐参考线',()=>{guides=!guides;sync()})
  const fadeTrack=range('参考图不透明度',0,100,0),percent=span('ref-percent')
  const model=button('模型',()=>setFade(0)),reference=button('参考图',()=>setFade(100))
  fadeTrack.oninput=()=>setFade(+fadeTrack.value)
  const blend=div('ref-blend',model,fadeTrack,reference,percent)
  const hint=span('ref-hint','拖动平移 · 滚轮缩放')
  const scale=range('参考图缩放',20,400,100),amount=span('ref-percent')
  scale.step=.1
  const mark=button('设置身高',()=>{marks=marks?null:[];refresh()},'ScanLine','secondary small','标记头顶和地面以适配图像')
  const mirror=tool('FlipHorizontal2','镜像参考图',()=>edit({flip:!focus.item().flip}))
  const reset=tool('RotateCcw','重置对齐',()=>{marks=null;fitViews();edit(face?facePlacement():{height:bodyHeight(),x:0,y:0,flip:false})})
  const done=button('完成',()=>{align=false;marks=null;refresh()},'Check','primary small')
  const crop=button('裁剪',()=>{
    const p=focus
    cropReference($('img',p.layer),p.angle,p.asset.add)
  },'Frame','secondary small')
  const {min,max,step,unitsPerPixel}=photoRotation
  const spin=attr(h('input','track'),{type:'range',min,max,step,'aria-label':'旋转参考图'})
  const rotation=attr(h('input'),{type:'number',min,max,step,'aria-label':'照片旋转',inputmode:'decimal'})
  const rotate=(degrees,phase)=>edit({rotation:clamp(+degrees.toFixed(2),min,max)},phase)
  const dial=stepper(spin,rotation,span('u','°'),'照片旋转',d=>rotate(+spin.value+d*step),unitsPerPixel)
  const tilt=div('ref-tilt',span('ref-rotate-label','旋转'),dial)
  spin.oninput=()=>rotate(+spin.value,'drag')
  spin.onchange=()=>rotate(+spin.value,'commit')
  rotation.onblur=()=>{
    if(Number.isFinite(rotation.valueAsNumber)&&rotation.valueAsNumber!==+spin.value)rotate(rotation.valueAsNumber)
    rotation.value=spin.value
  }
  rotation.onkeydown=e=>{
    if(e.key==='Escape'){e.stopPropagation();rotation.value=spin.value;rotation.blur()}
    if(e.key==='Enter')rotation.blur()
  }
  const adjustments=div('ref-adjust',crop,mark,span('ref-scale-label','缩放'),scale,amount,tilt,mirror,reset,done)
  const load=button('加载组',loadSet,'FolderOpen','secondary small ref-load','从其他项目导入参考图图像和对齐')
  load.setAttribute('aria-label','加载组')
  const match=cameraMatch(readCamera,writeCamera,()=>{matching=false;refresh()})
  const auto=attr(button('自动对齐',()=>runFit(),'Scan','primary small ref-auto','使用所有已加载视图拟合体形与姿势，包括放大显示时'),{'aria-label':'自动对齐'})
  async function runAppearance(mode=layer.value){
    if(mode==='lips')return fitPhoto(ctx,true)
    const saved=ctx.s
    try{
      const {solveAppearance}=await import('./appearance/solve.js')
      if(!active||!face||ctx.s!==saved)return
      const result=await solveAppearance(ctx,facePairs[0],mode)
      if(result){if(!split)setFade(0);refresh()}
      return result
    }catch(e){ctx.error(e)}
  }
  const appearance=attr(button('求解外观',()=>runAppearance(),'Palette','secondary small ref-auto ref-appearance',
    '拟合已对齐的正面照片。“仅皮肤”会保留眼睛、睫毛、妆容和嘴唇控件。“皮肤 + 眼睛”会在没有唇色贴图时估算唇色。“全部图层”会额外拟合脸颊和眉毛。“仅光照”只保持面部造型不变。'),
    {'aria-label':'求解外观'})
  const layer=attr(h('select','ref-scope'),{'aria-label':'外观图层',title:'选择“求解外观”可更改的内容'})
  layer.append(new Option('全部图层','all'),new Option('仅脸颊','cheeks'),new Option('仅眉毛','brows'),
    new Option('皮肤 + 眼睛','skin'),new Option('仅皮肤','complexion'),
    new Option('仅光照','lighting'),new Option('光照与曲率','light'),new Option('拟合嘴唇…','lips'))
  const scope=attr(h('select','ref-scope'),{'aria-label':'自动对齐控件',title:'选择要拟合的控件'})
  const kind=attr(h('select','ref-scope'),{'aria-label':'参考图类型',title:'根据照片标志点或手绘剪影进行拟合'})
  kind.append(new Option('照片','photos'),new Option('绘图','drawings'))
  kind.onchange=()=>ctx.edit(s=>{s.look.drawingFit=kind.value==='drawings'})
  const calibrate=tool('ScanLine','校准绘图视图',()=>{
    ctx.edit(s=>{s.look.calibrateDrawings=s.look.calibrateDrawings===false})
  })
  calibrate.setAttribute('aria-label','校准绘图视图')
  let scopeKey,showMatches=false
  const matches=tool('Waypoints','显示匹配 · 橙色圆环为照片点，青色圆点为模型点',()=>{
    showMatches=!showMatches
    pressed(matches,showMatches)
    if(showMatches)ctx.notify('橙色 · 照片     青色 · 模型')
    ctx.stage.render()
  },'ref-matches')
  matches.setAttribute('aria-label','显示匹配')
  pressed(matches,false)
  function syncScope(empty){
    const locked=isRigged(ctx.s)
    const drawing=drawingBoard(ctx.s,face,ctx.fixed)
    const key=[face,ctx.tab,ctx.crop,locked,ctx.fixed,ctx.s.engine,drawing].join()
    if(key!==scopeKey){
      scopeKey=key
      const options=[]
      if(!face&&!locked&&!ctx.fixed)options.push(...drawingScopes)
      if(!face&&!drawing){
        if(!locked&&!ctx.fixed&&ctx.s.engine==='epic')options.push(['glutes','仅臀部'])
        options.push(['pose','仅姿势'])
        if(ctx.s.engine==='epic')options.push(['hands','手腕'],['feet','脚踝'])
      }
      if(!drawing&&!locked&&ctx.s.engine==='epic'){
        if(face)options.push(['face','面部 + 俯仰'],['shape','仅造型'])
        else options.push(['face','面部'])
        options.push(['eyes','仅眼睛'],['mouth','仅嘴部'])
      }
      if(!drawing)options.push(['photo','仅照片'])
      scope.replaceChildren(...options.map(([id,label])=>new Option(label,id)))
      const choice={Pose:'pose',Hands:'hands',Feet:'feet',Eyes:'eyes',Face:ctx.crop==='mouth'?'mouth':'face'}[ctx.tab]
      if(options.some(([id])=>id===choice))scope.value=choice
    }
    if(face&&!locked){
      const profile=visiblePairs().some(p=>p.angle!=='Front'&&p.item())
      const opt=scope.querySelector('[value=face]')
      if(opt)opt.text=profile?'面部 + 俯仰':'面部'
      scope.title=profile?'“面部 + 俯仰”使用竖直的侧面图。“仅造型”会保留其旋转和头部姿势。':'选择要拟合的控件'
    }
    matches.hidden=!!marks||!visiblePairs().some(p=>p.matches&&p.matches.id===p.item()?.id&&p.matches.flip===p.item()?.flip)
    auto.disabled=scope.disabled=empty||!!marks
    auto.hidden=scope.hidden=!!marks
    kind.hidden=face||locked||ctx.fixed||ctx.s.engine!=='epic'||!!marks
    kind.value=drawing?'drawings':'photos'
    calibrate.hidden=kind.hidden||!drawing
    pressed(calibrate,ctx.s.look.calibrateDrawings!==false)
    calibrate.title='校准绘图视图 · '+(ctx.s.look.calibrateDrawings===false?'关闭，保持当前取景':'开启，估算取景与侧面姿势')
    appearance.hidden=!face||!!marks||align||matching||ctx.s.engine!=='epic'
    layer.hidden=appearance.hidden
    for(const option of layer.options)option.disabled=!['skin','complexion'].includes(option.value)&&(locked||!ctx.s.head)
    if(layer.selectedOptions[0]?.disabled)layer.value='skin'
    layer.disabled=appearance.disabled=!facePairs[0].item()
  }
  async function runFit(pair,mode=scope.value){
    const multi=!face&&['both','body','pose','glutes','outline'].includes(mode)
    const selected=(multi?bodyPairs:pair?[pair]:visiblePairs()).filter(p=>p.item())
    const wasFace=face,state=ctx.s
    if(ctx.loading||!selected.length)return
    if(face&&mode==='mouth'&&selected.some(p=>p.angle==='Front'))return fitPhoto(ctx,true)
    try{
      const {autoAlign}=await import('./auto-align/index.js')
      if(!active||ctx.s!==state||face!==wasFace)return
      outline.clear()
      const result=await autoAlign(ctx,selected,face,mode,outline.show)
      if(result){
        poseBounds=null
        if((!face&&focus)||(face&&!split))setFade(50)
        refresh()
      }
      return result
    }catch(e){ctx.error(e)}
  }
  const bodyHeight=()=>ctx.stage.figure.geometry.boundingBox.max.y
  const bodyPairs=angles.map(a=>makePair(a,false))
  const facePairs=faceAngles.map(a=>makePair(a,true))
  const outline=referenceOutline(ctx,bodyPairs,()=>runFit(null,'outline'))
  const controls=div('ref-controls',match.panel,adjustments,outline.panel,
    div('ref-row',load,layout,kind,calibrate,auto,scope,outline.toggle,appearance,layer,matches,blend,hint))
  function clearArmView(){
    for(const p of bodyPairs)if(p.armView){
      p.armView.dispose()
      p.armView=null
    }
  }
  function switchSet(isFace){
    clearArmView()
    outline.clear()
    for(const p of pairs)p.asset.clear()
    face=isFace
    pairs=face?facePairs:bodyPairs
    focus=null;matching=false;align=false;marks=null;fade=gridFade=0;split=true
    if(face)profile=pairs[2].item()&&!pairs[1].item()?'Right':'Left'
    tabs=choose('参考图视图',(face?['Both',...faceAngles]:['All',...angles]).map(a=>[a,angleName(a)]),face?'Both':'All',
      id=>select(pairs.find(p=>p.angle===id)??null),'ref-tabs')
    navigation.replaceChildren(tabs)
    stage.classList.toggle('ref-face',face)
    grid.replaceChildren(...pairs.map(p=>p.top),...pairs.map(p=>p.bottom))
    $('span',mark).textContent=face?'眼睛到下巴':'设置身高'
    mark.title=face?'标记眼线和下巴以居中并缩放照片':'标记头顶和地面以适配图像'
  }
  switchSet(false)
  const joint=new Vector3(),anchor=new Vector3()
  const point=new Vector3()
  const viewportBefore=new Vector4(),scissorBefore=new Vector4()

  function readCamera(){
    const item=focus.item()
    if(item.camera)return item.camera
    const image=$('img',focus.layer)
    const ratio=image.naturalWidth/image.naturalHeight||1
    return {...cameraDefaults,pivot:face?0:bodyHeight()/2,frame:clamp(item.height*ratio,.05,100)}
  }
  function writeCamera(values,phase='commit'){
    if(!focus?.item())return
    const camera=values&&{...readCamera(),...values}
    if(camera)delete camera.animeFit
    ctx.edit(s=>{
      const ref=s.attachments[focus.key]
      if(camera)ref.camera=camera
      else delete ref.camera
    },phase,{scene:false})
    ctx.stage.render()
  }
  function adjustCamera(dx,dy,orbit){
    const c=readCamera()
    if(orbit)writeCamera({yaw:clamp(c.yaw-dx*90,-90,90),pitch:clamp(c.pitch+dy*90,-80,80)},'drag')
    else writeCamera({x:clamp(c.x+dx,-10,10),y:clamp(c.y-dy,-10,10)},'drag')
  }

  async function loadSet(){
    const state=ctx.s,file=await readFile(projectTypes+',.zip')
    if(!file||state!==ctx.s)return
    const items=await ctx.task('正在读取参考图…',async()=>{
      if(file.size>256e6)throw Error('请选择小于 256 MB 的项目。')
      const data=await readProject(new Uint8Array(await file.arrayBuffer()),ctx.library,{referencesOnly:true})
      const refs=pairs.map(p=>p.key).filter(key=>data.attachments[key])
      if(!refs.length)throw Error('该项目没有'+(face?'面部':'体形')+'参考图。')
      return Object.fromEntries(refs.map(key=>[key,data.attachments[key]]))
    })
    if(!items||ctx.s!==state)return
    ctx.edit(s=>Object.assign(s.attachments,items),'commit',{scene:false,panel:face})
    if(face&&pairs[2].item()&&!pairs[1].item())profile='Right'
    select(null);fitViews()
    ctx.notify('已从 '+file.name+' 加载参考图')
  }

  function makePair(angle,isFace){
    const key=slot(angle,isFace)
    const item=()=>ctx.s.attachments[key]
    const upper=h('img'),lower=h('img')
    upper.alt=lower.alt=angleName(angle)+'参考图'
    const layer=div('ref-layer',upper)
    if(isFace)upper.onload=()=>ctx.guides?.paint()
    const expand=button(angleName(angle),()=>select(pair),'Expand','ref-badge','检查'+angleName(angle))
    const lens=attr(button('正交',()=>{
      if(!focus)select(pair)
      matching=true;align=false;marks=null
      if(fade===0||fade===100)fade=50
      refresh()
    },'Camera','ref-badge ref-lens','将相机匹配到'+angleName(angle)+'参考图'),{'aria-label':'匹配'+angleName(angle)+'相机'})
    const add=attr(button('添加'+angleName(angle),()=>asset.add(),'Image','ref-add'),{'aria-label':'添加'+angleName(angle)+'参考图'})
    const alignButton=button('对齐',()=>{
      if(!focus)select(pair)
      matching=false;align=true
      if(fade===0||fade===100)fade=50
      refresh()
    },'Move','ref-align','对齐'+angleName(angle)+'参考图')
    alignButton.setAttribute('aria-label',alignButton.title)
    const change=tool('Upload','替换'+angleName(angle)+'参考图',()=>asset.add())
    const remove=tool('Trash2','移除'+angleName(angle)+'参考图',()=>{
      if(focus===pair){align=false;marks=null}
      ctx.edit(s=>delete s.attachments[key],'commit',{scene:false,panel:isFace})
      refresh()
    })
    const actions=div('ref-actions',alignButton,change,remove)
    const rig=document.createElementNS('http://www.w3.org/2000/svg','svg')
    rig.setAttribute('class','overlay ref-rig')
    rig.setAttribute('aria-hidden','true')
    const top=div('ref-cell ref-model',rig,layer,expand,lens)
    const markers=rig.cloneNode()
    markers.setAttribute('class','overlay ref-points')
    top.append(markers)
    const guides=rig.cloneNode()
    guides.setAttribute('class','overlay ref-face-guides')
    if(isFace)top.append(guides)
    const bottom=div('ref-cell ref-image',lower,actions,add)
    const asset=referenceImage(ctx,angle,[upper,lower],()=>{
      pair.crop=null;pair.view=initialView()
      if(focus===pair){marks=null;fade=50}
      if(isFace&&angle!=='Front')profile=angle
      ctx.stage.render()
    },isFace)
    const pair={angle,key,item,viewCamera:cameraForReference(),top,bottom,asset,rig,markers,guides,layer,actions,add,expand,lens,view:initialView()}
    if(!isFace&&angle==='Side'){
      pair.armToggle=button('侧面手臂姿势',()=>{
        if(!sideArmPoseAvailable(ctx))return
        ctx.edit(s=>{s.look.sideArmPose=s.look.sideArmPose===false},'commit',{scene:false})
        refresh()
      },'','ref-badge ref-arm-pose')
      pair.armToggle.hidden=true
      top.append(pair.armToggle)
    }
    if(!isFace){
      pair.pose=poseGizmo(ctx,top,pair)
      rig.onpointerdown=e=>{
        if(!editingPose()||!e.isPrimary||e.button!==0)return
        poseCell=pair
        pair.pose.pointerDown(e)
      }
    }
    for(const cell of [top,bottom]){
      cell.dataset.angle=angle
      cell.ondragover=e=>{e.preventDefault();cell.classList.add('dropping')}
      cell.ondragleave=()=>cell.classList.remove('dropping')
      cell.ondrop=e=>{
        e.stopPropagation();e.preventDefault();cell.classList.remove('dropping')
        if(e.dataTransfer.files.length)asset.add(e.dataTransfer.files[0])
      }
      cell.onwheel=e=>{
        e.preventDefault()
        if(marks||poseCell?.pose.dragging)return
        const rect=cell.getBoundingClientRect()
        zoomAt(pair,Math.exp(-e.deltaY*(e.deltaMode?.04:.0015)),e.clientX-rect.left,e.clientY-rect.top)
        ctx.stage.render()
      }
      cell.ondblclick=e=>{if(!e.target.closest('button,.ref-rig,.pose-float')&&!align&&!matching)select(focus?null:pair)}
      bindDrag(cell,pair)
    }
    return pair
  }

  function edit(values,phase='commit'){
    if(!focus?.item())return
    ctx.edit(s=>Object.assign(s.attachments[focus.key],values),phase,{scene:false})
  }
  function resizeImage(phase){
    const item=focus.item(),height=frameHeight()*scale.value/100
    if(face)return edit({height},phase)
    // Keep the point on the floor fixed while scaling.
    const ratio=height/item.height
    edit({height,y:clamp(item.y*ratio,-100,100),x:clamp(item.x*ratio,-100,100)},phase)
  }
  scale.oninput=()=>resizeImage('drag')
  scale.onchange=()=>resizeImage('commit')

  function markPoint(cell,e){
    const r=$('img',cell).getBoundingClientRect()
    if(!r.height||e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)return
    const point={x:(e.clientX-r.left-r.width/2)/r.height,y:(e.clientY-r.top)/r.height}
    if(!marks.length){marks.push(point);refresh();return}
    try{
      const placement=face?registerFace({...marks[0],y:marks[0].y-.5},{...point,y:point.y-.5},focus.eye,focus.chin):
        registration(marks[0],point,bodyHeight())
      marks=null;focus.view=initialView()
      edit(placement);refresh()
    }catch(e){ctx.notify(e.message,true)}
  }
  function bindDrag(cell,pair){
    let drag
    cell.onpointerdown=e=>{
      if(e.button!==0||!e.isPrimary||e.target.closest('button,.pose-float'))return
      e.preventDefault()
      if(marks){markPoint(cell,e);return}
      cell.setPointerCapture(e.pointerId)
      drag={x:e.clientX,y:e.clientY,move:align&&!e.shiftKey,camera:matching&&!e.shiftKey,orbit:e.altKey,changed:false}
    }
    cell.onpointermove=e=>{
      if(!drag||!cell.hasPointerCapture(e.pointerId))return
      const dx=(e.clientX-drag.x)/pair.unit,dy=(e.clientY-drag.y)/pair.unit
      drag.x=e.clientX;drag.y=e.clientY
      if(drag.camera){
        adjustCamera(dx,dy,drag.orbit)
        drag.changed=true
      }else if(drag.move){
        const ref=pair.item()
        edit({x:clamp(ref.x+dx,-100,100),y:clamp(ref.y-dy,-100,100)},'drag')
        drag.changed=true
      }else{
        pair.crop=null
        pair.view.x+=dx;pair.view.y+=dy
        ctx.stage.render()
      }
    }
    cell.onlostpointercapture=()=>{
      if(drag?.changed)edit({})
      drag=null
    }
  }
  function zoomAt(p,factor,x,y){
    p.crop=null
    const v=p.view,next=clamp(v.zoom*factor,.25,80)
    const k=(1-v.zoom/next)/p.unit
    v.x-=(x-p.cx)*k;v.y-=(y-p.floor)*k
    v.zoom=next
  }
  function zoomViews(factor){
    for(const p of visiblePairs())zoomAt(p,factor,p.top.clientWidth/2,p.top.clientHeight/2)
    ctx.stage.render()
  }
  function frameRegion(id,side){
    if(!active||marks)return
    const close=['head','eyes','mouth','feet','hands','handPair'].includes(id)
    for(const p of pairs){
      p.crop=close?{id,side}:null
      if(!close)p.view=initialView()
    }
    ctx.stage.render()
  }
  function fitViews(){
    poseBounds=null
    for(const p of visiblePairs()){p.crop=null;p.view=initialView()}
    ctx.stage.render()
  }
  function select(pair){
    if(face){
      if(pair&&pair.angle!=='Front')profile=pair.angle
      if(pair&&ctx.precision&&ctx.precision.angle!==pair.angle){
        ctx.precision.angle=pair.angle
        if(ctx.sub==='Precision'&&ctx.precision.mode==='Reference')ctx.panel(true)
      }
      split=!pair
      fade=split?0:50
    }else if(!focus){gridFade=fade;if(pair&&!fade)fade=50}
    matching=!!(matching&&pair?.item())
    align=false;marks=null;focus=pair
    if(pair&&!face)poseCell=pair
    if(!face&&!pair)fade=gridFade
    refresh()
  }
  function setFade(value){
    fade=value
    fadeTrack.value=value
    percent.textContent=value+'%'
    grid.style.setProperty('--fade',value/100)
  }
  function refresh(){
    sync()
    ctx.stage.render()
  }
  function attach(){mount();ctx.stage.setPreview(active?draw:null)}
  async function openOrClose(){
    if(active)return close()
    if(ctx.motion.dynamic)ctx.motion.stop()
    if(ctx.comparing)await ctx.compare(null)
    ctx.view.stop()
    active=true
    attach();refresh()
    if(['eyes','mouth','feet','hands','handPair'].includes(ctx.crop))frameRegion(ctx.crop,ctx.crop==='eyes'?ctx.eyeSelection||'both':ctx.side)
  }
  async function showFaces(angle){
    if(!face)switchSet(true)
    if(!active)await openOrClose()
    select(facePairs.find(p=>p.angle===angle)??null)
  }
  function close(){
    clearArmView()
    outline.clear()
    if(focus||face)fade=gridFade
    split=true
    poseBounds=null
    active=false;keepSet=false;focus=null;matching=false;align=false;marks=null
    for(const p of bodyPairs)p.asset.clear()
    attach();refresh()
  }
  function shortcut(e){
    if(editingPose()&&!e.repeat&&!e.target.matches('input')&&poseCell?.pose.shortcut(e.key.toLowerCase()))return true
    if(e.key==='Escape'&&!$('.popover')&&!ctx.dom.root.matches('.open-gallery,.open-inspector')){
      if(outline.escape())return true
      if(matching){matching=false;refresh()}
      else if(marks||align){if(marks)marks=null;else align=false;refresh()}
      else if(focus)select(null)
      else close()
      return true
    }
    if(e.key==='5'&&focus?.item()&&!marks){
      writeCamera({ortho:!readCamera().ortho})
      return true
    }
    if((align||matching)&&!marks&&e.key.startsWith('Arrow')&&!e.target.matches('input')){
      e.preventDefault()
      const step=(e.shiftKey?10:1)/focus.unit,{x,y}=matching?readCamera():focus.item()
      const limit=matching?10:100
      const move={x:clamp(x+step*((e.key==='ArrowRight')-(e.key==='ArrowLeft')),-limit,limit),
        y:clamp(y+step*((e.key==='ArrowUp')-(e.key==='ArrowDown')),-limit,limit)}
      if(matching)writeCamera(move)
      else edit(move)
      return true
    }
    return false
  }
  function syncArmPose(p){
    const toggle=p.armToggle
    if(!toggle)return false
    const visible=!!p.item()?.armPose&&drawingReferences(ctx.s)&&!marks
    const available=visible&&sideArmPoseAvailable(ctx)
    const enabled=available&&!!referenceArmPose(ctx.s)
    toggle.hidden=!visible
    toggle.disabled=!available
    pressed(toggle,enabled)
    const label=enabled?'侧面手臂姿势':'共享姿势'
    if(toggle.firstElementChild.textContent!==label)toggle.firstElementChild.textContent=label
    toggle.title=!available?'编辑、动画播放或穿着已拟合服装时使用共享姿势':
      enabled?'显示共享的手臂与手部姿势':'使用根据侧面图像拟合的手臂与手部旋转'
    if(p.armEnabled===enabled)return false
    p.armEnabled=enabled
    if(!enabled&&!ctx.bodyPreview)clearArmView()
    if(p.crop)p.crop.w=null
    return true
  }
  function sync(){
    stage.classList.toggle('ref-active',active)
    const useFace=ctx.tab==='Face'||ctx.tab==='Eyes'||
      ctx.tab==='Hair'&&ctx.sub==='Brows & lashes'||ctx.tab==='Style'&&ctx.sub==='Makeup'
    // A top-tab crop should keep the current front, side and back photos.
    // Opening References from the face editor still starts in the face set.
    const changed=face!==useFace&&(!active||!keepSet&&!useFace||ctx.s.engine!=='epic')
    if(changed)switchSet(useFace)
    changeSet.hidden=!useFace||align||matching
    pressed(changeSet,face)
    changeSet.title=face?'显示体形参考图':'显示面部参考图'
    if(face)for(const p of facePairs)p.asset.sync(p.item())
    if(!active)return
    if(!focus?.item()){matching=false;align=false;marks=null}
    match.sync(matching)
    const paired=face&&split&&!align&&!matching
    grid.classList.toggle('ref-single',!!focus&&!paired)
    grid.classList.toggle('ref-paired',paired)
    grid.classList.toggle('ref-dual',face&&!focus)
    layout.hidden=!face||align||matching
    for(const b of layout.children)pressed(b,b.dataset.id===(split?'Split':'Overlay'))
    grid.classList.toggle('ref-guides',!marks&&(align||guides))
    grid.classList.toggle('ref-moving',align||matching)
    grid.classList.toggle('ref-marking',!!marks)
    for(const b of tabs.children)pressed(b,b.dataset.id===(focus?.angle||(face?'Both':'All')))
    pressed(guide,guides)
    pressed(mark,!!marks)
    load.hidden=align||matching
    adjustments.hidden=!align
    tilt.hidden=!face||!!marks
    hint.textContent=marks&&face?(marks.length?'点击下巴底部':focus.angle==='Front'?'点击双眼之间中点':'点击可见眼睛中心'):
      marks?(marks.length?'点击两脚之间的地面':'点击头顶'):
      matching?'拖动模型 · Alt+拖动旋转 · Shift+拖动平移':align?'拖动图像 · Shift+拖动平移':'拖动平移 · 滚轮缩放'
    blend.hidden=!!marks
    for(const b of [guide,scale,mirror,crop])b.disabled=!!marks
    if(align){
      const item=focus.item()
      const value=Math.round(1000*item.height/frameHeight())/10
      scale.value=value;amount.textContent=value+'%'
      pressed(mirror,item.flip)
      if(face){
        spin.value=item.rotation??0
        dial.style.setProperty('--amount',100*(+spin.value-min)/(max-min)+'%')
        if(document.activeElement!==rotation)rotation.value=spin.value
      }
    }
    setFade(fade)
    const visible=visiblePairs()
    const empty=!visible.some(p=>p.item())
    syncScope(empty)
    outline.sync(!face&&!empty&&!align&&!matching&&!marks)
    for(const b of [model,reference,fadeTrack])b.disabled=empty
    let armChanged=false
    for(const p of pairs){
      if(syncArmPose(p))armChanged=true
      const item=p.item(),single=p===focus
      p.top.hidden=!visible.includes(p);p.bottom.hidden=p.top.hidden||(face?!paired:!!focus);p.expand.hidden=single||p.bottom.hidden&&!item
      p.add.hidden=!!item;p.layer.hidden=!item;p.actions.hidden=!item||align||matching
      p.lens.hidden=!item||align||matching
      const label=!item?.camera||item.camera.ortho?'正交':item.camera.focal+' mm'
      const text=$('span',p.lens)
      if(text.textContent!==label)text.textContent=label
      const parent=p.bottom.hidden?p.top:p.bottom
      p.top.classList.toggle('ref-inline',p.bottom.hidden)
      if(p.add.parentNode!==parent)parent.append(p.actions,p.add)
      if(!face)p.asset.sync(item)
      positionImage(p)
    }
    if(changed||armChanged)ctx.stage.render()
  }

  function positionImage(p){
    const item=p.item()
    if(!item||!p.unit||p.top.hidden)return
    const style=p.top.style
    for(const cell of [p.top,p.bottom]){
      const s=cell.style
      s.setProperty('--image-x',p.cx+item.x*p.unit+'px')
      s.setProperty('--image-y',p.floor-item.y*p.unit+'px')
      s.setProperty('--image-height',item.height*p.unit+'px')
      s.setProperty('--flip',item.flip?-1:1)
      if(face)s.setProperty('--rotation',(item.rotation??0)+'deg')
    }
    if(marks?.length){
      const rect=$('img',p.layer).getBoundingClientRect()
      style.setProperty('--crown',rect.top-p.top.getBoundingClientRect().top+marks[0].y*rect.height+'px')
    }else style.removeProperty('--crown')
  }

  // One live WebGL scene, cropped to the model cells. Each pair and the
  // translucent copy use exactly the same world-to-screen transformation.
  function draw(){
    const {renderer,scene,floor,figure}=ctx.stage
    const root=viewport.getBoundingClientRect()
    viewport.style.setProperty('--ref-bg',ctx.dom.host.style.backgroundImage)
    if(!root.width||!root.height||face&&!ctx.body.head)return
    const {min,max}=figure.geometry.boundingBox
    // Keep registration fixed even if moving an extremity changes the bounds.
    if(face||!posing(ctx)||poseBounds?.preset!==ctx.s.preset)poseBounds=null
    const bounds=poseBounds??{height:max.y,width:2*Math.max(Math.abs(min.x),Math.abs(max.x),Math.abs(min.z),Math.abs(max.z)),preset:ctx.s.preset}
    if(!face&&posing(ctx))poseBounds=bounds
    if(face){
      anchor.fromArray(ctx.model.joints,3*ctx.body.jointNames.indexOf('head')).add(figure.group.position)
      anchor.y+=.052;anchor.z+=.024
    }
    const visible=floor.floor.visible,scissoring=renderer.getScissorTest()
    renderer.getViewport(viewportBefore);renderer.getScissor(scissorBefore)
    try{
      floor.floor.visible=false
      renderer.clear()
      renderer.setScissorTest(true)
      for(const p of visiblePairs()){
        const rect=p.top.getBoundingClientRect(),w=rect.width,h=rect.height
        if(!w||!h)continue
        syncArmPose(p)
        if(p.armEnabled){
          if(p.armView?.body!==ctx.body){
            clearArmView()
            p.armView=createReferenceArmView(ctx.body)
          }
          p.armView.update(ctx)
        }
        const side=p.armEnabled?p.armView:null
        const model=side?.model??ctx.stage.model
        const base=face?Math.min(h/faceFrame,w/.255):Math.min(h*.84/bounds.height,w*.92/bounds.width)
        if(p.crop&&(p.crop.w!==w||p.crop.h!==h)){
          const cropCtx=side?{body:ctx.body,stage:{model,figure}}:ctx
          p.view=referenceCrop(cropCtx,p,p.crop,face?anchor:null,face?0:.5*bounds.height,w,h,base)
          Object.assign(p.crop,{w,h})
        }
        const unit=p.unit=base*p.view.zoom
        const cx=p.cx=w/2+p.view.x*unit
        const fy=p.floor=h/2+((face?0:.5*bounds.height)+p.view.y)*unit
        for(const cell of [p.top,p.bottom]){
          cell.style.setProperty('--cx',cx+'px')
          cell.style.setProperty('--floor',fy+'px')
        }
        positionImage(p)
        const camera=p.camera=p.viewCamera(p.angle,p.item()?.camera,w,h,unit,cx,fy)
        if(face){
          camera.position.add(anchor)
          camera.updateMatrixWorld()
          const project=(id,positions=ctx.stage.model.positions)=>{
            point.fromArray(positions,id*3).add(figure.group.position).project(camera)
            return [(1+point.x)*w/2,(1-point.y)*h/2]
          }
          if(marks){
            const {origin,eyes,chin}=landmarks(project,ctx.body.head.mirrorVertex)
            const toLocal=([x,y])=>({x:(x-cx)/unit,y:(fy-y)/unit})
            p.eye=toLocal(p.angle==='Front'?origin:eyes[p.angle==='Left'?1:0])
            p.chin=toLocal(chin)
          }
          const guide=p.angle==='Front'&&!marks&&ctx.balance?.active&&ctx.tab==='Face'&&['Shape','Precision'].includes(ctx.sub)
          p.guides.innerHTML=guide?ctx.balance.overlay(project,ctx.stage.model.positions):''
        }
        if(!face)outline.paint(p)
        drawMatches(p,model,(array,id)=>{
          point.fromArray(array,id*3).add(figure.group.position).project(camera)
          return [(1+point.x)*w/2,(1-point.y)*h/2]
        },face,showMatches&&!marks)
        if(marks)continue
        const x=rect.left-root.left,y=root.bottom-rect.bottom
        renderer.setViewport(x,y,w,h);renderer.setScissor(x,y,w,h)
        if(side)side.render(ctx.stage,camera)
        else renderer.render(scene,camera)
      }
    }finally{
      renderer.setScissorTest(scissoring)
      renderer.setViewport(viewportBefore);renderer.setScissor(scissorBefore)
      floor.floor.visible=visible
    }
  }
  function paintRig(){
    const edit=editingPose()
    if(edit)poseCell=focus||poseCell||bodyPairs[0]
    const interactive=edit&&ctx.poseBones!==false
    const show=edit?interactive:ctx.s.look.shade==='rig'
    for(const p of visiblePairs()){
      const {rig,camera}=p
      rig.classList.toggle('editable',interactive)
      if(!interactive)p.pose?.draw(false)
      if(!camera||marks||!show){
        if(rig.firstChild)rig.replaceChildren()
        continue
      }
      const {width:w,height:h}=p.top.getBoundingClientRect()
      rig.innerHTML=ctx.guides.skeleton((joints,id)=>{
        joint.fromArray(p.armEnabled&&p.armView?p.armView.model.joints:joints,3*id).add(ctx.stage.figure.group.position).project(camera)
        return [(1+joint.x)*w/2,(1-joint.y)*h/2,joint.z]
      },interactive?p.pose:null,p===poseCell,[w,h])
    }
  }
  // The renderer uses a separate camera per cell. Keep the exact projection
  // used for its last draw, including any calibrated lens or face offset.
  function surface(target){
    if(marks)return
    const p=visiblePairs().find(pair=>pair.top.contains(target))
    if(p?.camera&&(!p.item()||fade<100))return {element:p.top,camera:p.camera,mesh:p.armEnabled?p.armView?.mesh:undefined}
  }
  return {frameRegion,paintRig,runFit,runAppearance,attach,sync,shortcut,openOrClose,close,showFaces,
    navigation:[navigation],actions:[changeSet,guide],strip:controls,surface,zoom:zoomViews,fit:fitViews,
    get locked(){return !!marks},
    get scale(){
      const views=visiblePairs(),zoom=views[0].view.zoom
      return views.every(p=>Math.abs(p.view.zoom-zoom)<.001)?zoom:null
    },
    onToolChange(preserve){keepSet=preserve},
    facePair:angle=>facePairs.find(p=>p.angle===angle),
    get faceAngle(){return active&&face?focus?.angle:null},get active(){return active}}
}
