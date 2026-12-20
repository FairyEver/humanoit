import {cameraEditor,cameraDefaults,viewOptions,cameraReport} from './custom-views.js'
import {cameraSummary} from '../conform/viewpoints.js'
import {pointLabel} from '../conform/head-target.js'
import {Matrix4} from 'three'
import './custom-mesh.css'
import {commitConform,commitCustomBody} from '../conform/apply.js'
import {readScan,measureScan} from '../conform/read-scan.js'
import {availablePins,readPins} from '../conform/scan-pins.js'
import {buildTarget,registrationDefaults,demoScan,movePins} from '../conform/custom-target.js'
import {fitCustom,alignCustomHead,refineCustom,releaseCustomFit,customKeypoints,customDefaults,refinementDefaults,faceDefaults} from '../conform/custom/index.js'
import {customPreview} from './custom-preview.js'
import {line,range,numeric,fold,manualFields,faceFields,refinementFields,pointFields,viewFields} from './custom-fields.js'
import {attr,div,span,h,button,tool,select,choose,info,toggle,fmt,readFile,download,slug,icon,pressed} from './ui.js'

const count=n=>n.toLocaleString('en-US')
const nextPaint=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
const pinList=s=>Array.from(s.pins,([index,position])=>({index,position}))
const modes=[['scan','扫描'],['aligned','对齐'],['overlay','叠加'],['result','贴合'],['neutral','中性'],['error','距离']]
const steps=[['Input','输入'],['Points','点位'],['Solve','求解'],['Review','检查']]
const upAxes=[['y','Y 朝上'],['z','Z 朝上'],['negative','Y 朝下']]
const heading=[['0','0°'],['90','90°'],['180','180°'],['270','270°']]
const sizes=[['m','米'],['cm','厘米'],['mm','毫米']]
const defaults=()=>({
  ...cameraDefaults(),align:registrationDefaults(),file:null,head:null,target:null,fit:null,distances:null,step:'Input',mode:'overlay',
  pins:new Map(),points:false,lines:true,selected:24088,showAll:false,pointSize:1,pinColor:'#61dfec',markerColor:'#ffffff',
  scanColor:'#729ebd',guideColor:'#e4976d',opacity:.62,guideOpacity:1,wire:false,style:'depth',
  auto:true,fitFace:true,manualPass:'body',faceSettings:{...faceDefaults},fitPose:true,estimateJoints:false,useRotations:false,refine:true,delta:1,alignFirst:true,lockScale:false,
  lockTranslation:false,fitRotation:true,weld:true,settings:{...customDefaults},refinement:{...refinementDefaults},
  pending:false,busy:false
})
export async function customDialog(ctx,modal,first,example=false){
  if(ctx.s.engine!=='epic')return ctx.notify('自定义网格贴合需要 MetaHuman 体形模型。')
  if(ctx.motion?.active)ctx.motion.stop()
  const {main,dialog,close}=modal('自定义网格',{cls:'custom-window'})
  const b=ctx.runtime.root,s=defaults()
  if(['head','camera'].includes(example))s.align.variant='head'
  const onlyHead=()=>s.align.variant==='head'
  const hasHead=()=>s.target&&(s.target.variant!=='body'||s.target.head)
  const needsPoints=()=>onlyHead()&&!s.align.aligned&&s.pins.size<3&&cameraSummary(s.viewports).unique<3
  let operation=null,closed=false,measurement=null,tab='Input',history=[]
  // Preserve the coordinate frame across invalid intermediate inputs.
  let registration=null
  const message=attr(div('scan-status'),{role:'status','aria-live':'polite'})
  const bar=h('progress','scan-progress')
  const area=div('scan-canvas')
  const blank=div('scan-empty',icon('ScanLine',42),h('h3','','贴合扫描模型或角色'),
    info('将直立身体拖放到此处。无需匹配的多边形布局。'),
    button('选择 OBJ 或 GLB',()=>open('file'),'FolderOpen','primary'),button('试试示例',()=>open('file',null,true),'Box','link'))
  const views=choose('检查表面',modes,s.mode,changeMode,'scan-modes')
  const viewport=div('scan-viewport',area,blank,views)
  const nav=choose('自定义网格流程',steps,s.step,step,'scan-nav')
  const panel=div('scan-panel')
  const sidebar=div('scan-side',nav,panel)
  const cancel=button('取消',close,'','secondary')
  const stop=button('停止',()=>operation?.abort(),'X','secondary')
  const fit=button('运行贴合',()=>run(false),'Play','primary')
  const refine=button('优化顶点',()=>run(true),'Waypoints','secondary')
  const apply=button('应用贴合',commit,'Check','primary')
  const actions=div('scan-actions',cancel,stop,refine,fit,apply)
  const busyBox=div('scan-message',message,bar)
  const footer=div('scan-footer',busyBox,actions)
  main.append(viewport,sidebar,footer)
  const preview=customPreview(b,area,s,{select:selectPoint,pin:setPin,select2d:(...args)=>cameras.set(...args),put2d:(...args)=>cameras.put(...args),curve:(...args)=>cameras.curve(...args)})
  const cameras=cameraEditor(ctx,b,s,preview,{redraw,changed,say,onlyHead,alignPreview,needsPoints})
  const x=dialog.querySelector('.modal-top button')
  const invalidate=preview.invalidate
  dialog.oncancel=e=>{if(s.busy){e.preventDefault();operation?.abort()}}
  dialog.addEventListener('close',()=>{
    closed=true;operation?.abort();measurement?.abort()
    preview.dispose();releaseCustomFit(b).catch(()=>{})
    s.file=s.head=s.target=s.fit=s.distances=null
  })
  dialog.ondragover=e=>{e.preventDefault();e.stopPropagation();if(!s.busy)viewport.classList.add('over')}
  dialog.ondragleave=e=>{if(!dialog.contains(e.relatedTarget))viewport.classList.remove('over')}
  dialog.ondrop=e=>{
    e.preventDefault();e.stopPropagation();viewport.classList.remove('over')
    if(!s.busy&&e.dataTransfer.files.length)open(e.target.closest('[data-scan-slot="head"]')?'head':'file',e.dataTransfer.files[0])
  }
  function say(text,issue=false){
    message.textContent=text;message.title=text;message.classList.toggle('issue',issue)
  }
  function update(){
    if(closed)return
    sidebar.inert=s.busy
    x.disabled=s.busy
    dialog.setAttribute('aria-busy',String(s.busy))
    stop.hidden=!operation;bar.hidden=!s.busy
    fit.disabled=!s.target||s.busy||needsPoints();cancel.hidden=s.busy
    fit.hidden=s.busy
    fit.className=s.fit&&!s.pending?'secondary':'primary'
    refine.hidden=!s.fit||s.busy||s.step==='Input'
    refine.disabled=!!s.pending&&s.pending!=='refine'
    apply.hidden=!s.fit||s.busy;apply.disabled=!!s.pending
    views.hidden=!s.target
    blank.hidden=!!s.file||s.busy
    blank.querySelector('h3').textContent=onlyHead()?'贴合头部扫描':'贴合扫描模型或角色'
    blank.querySelector('.hint').textContent=onlyHead()?'将单独的头部拖放到此处。使用配对点进行对齐。':'将直立身体拖放到此处。无需匹配的多边形布局。'
    for(const el of views.querySelectorAll('button')){
      const id=el.dataset.id
      pressed(el,(s.mode==='coverage'?'overlay':s.mode)===id)
      el.disabled=(!s.fit&&['neutral','error','result'].includes(id))||(id==='error'&&!s.distances)
    }
    for(const el of nav.querySelectorAll('button')){
      const id=el.dataset.id
      pressed(el,s.step===id)
      el.disabled=(id==='Review'&&!s.fit)||(id!=='Input'&&!s.target)
    }
    invalidate()
  }
  function changeMode(mode){
    s.mode=mode
    if(s.step==='Points'&&!['scan','overlay','aligned'].includes(mode))return step('Review')
    update()
  }
  function step(id){
    if(s.busy)return
    s.step=id;s.points=id==='Points'
    if(s.points&&!['scan','overlay','aligned'].includes(s.mode))s.mode='overlay'
    redraw()
  }
  function clearFit(){
    s.pending=false;s.fit=null;s.distances=null;s.delta=1
    measurement?.abort();measurement=null
    if(!['scan','overlay','aligned'].includes(s.mode))s.mode='overlay'
  }
  function changed(scope='solve'){
    if(s.fit){
      s.pending=s.pending==='solve'?'solve':scope
      say(s.pending==='refine'?'优化顶点以查看新设置。':'设置已更改。应用前请重新运行贴合。')
    }
    update()
  }
  async function task(label,fn,cancellable=true){
    if(s.busy||closed)return
    s.busy=true;bar.removeAttribute('value')
    operation=cancellable?new AbortController():null
    say(label);update()
    try{
      await nextPaint()
      operation?.signal.throwIfAborted()
      await fn(operation?.signal)
    }catch(e){
      if(!closed)say(e.name==='AbortError'?'已停止。角色未发生更改。':e.message||'无法完成贴合。',e.name!=='AbortError')
    }finally{
      s.busy=false;operation=null;preview.live(null)
      if(!closed)redraw()
    }
  }
  function resetPins(){
    registration=null;history=[];s.pins.clear();cameras.reset()
  }
  function rebuild(preserve=true){
    clearFit()
    s.target=null
    try{
      if(s.file){
        const value=buildTarget(b,s.file,s.align.variant==='body'?s.head:null,s.align)
        if(registration&&preserve){
          cameras.rebase(registration,value.matrix)
          const pins=movePins(pinList(s),registration,value.matrix)
          s.pins=new Map(pins.map(p=>[p.index,p.position]))
          history=[]
        }
        registration=value.matrix;s.target=value
        if(!listPoints().some(k=>k.index===s.selected))s.selected=listPoints()[0].index
        say(needsPoints()?'打开点位并配对三个或更多特征点以对齐头部。':'检查对齐，按需添加点对，然后运行贴合。')
      }else say('本地处理。原始文件保留在此设备上。')
    }catch(e){say(e.message,true)}
    preview.setTarget(s.target)
    if(!s.target){s.step='Input';s.points=false}
    redraw()
  }
  async function open(slot,file,sample=false){
    if(s.busy||closed)return
    if(!sample&&!file)file=await readFile('.glb,.obj')
    if(!sample&&!file)return
    await task(sample?'正在准备示例…':'正在读取 '+file.name+'…',async signal=>{
      const mesh=sample?await demoScan(b,s.align.variant):await readScan(file,{signal,onProgress:say})
      signal.throwIfAborted()
      if(!sample)mesh.fileName=file.name
      if(slot==='file'){
        const variant=sample&&!onlyHead()?'combined':s.align.variant
        s.align={...registrationDefaults(),variant}
        if(sample)s.head=null
      }
      resetPins();s[slot]=mesh;s.mode='overlay';s.step='Input';s.points=false
      rebuild(false)
      if(sample&&onlyHead()&&s.target&&mesh.known){
        if(example==='camera'){
          s.step='Points';s.space='2d';s.points=true
          await nextPaint();cameras.capture();cameras.sample()
        }else if(example==='head'){
          assignSample()
          s.target.alignment=await alignCustomHead(b,pinList(s),{signal})
          s.step='Points';s.points=true
          say('已知示例点已对齐。请添加更多点或运行面部贴合。')
        }else say('打开点位以加载已知示例点对，或自行放置。')
      }
    })
  }
  function reset(){
    s.align=registrationDefaults();s.file=s.head=null;resetPins();rebuild(false)
  }
  function setA(key,value,keep=true){
    s.align[key]=value
    if(!keep)resetPins()
    rebuild(keep)
  }
  function assignSample(){
    const sample=listPoints().filter(k=>['P1','P4','P5','P33','P43','P52','P59'].includes(k.name))
    const known=s.file.known
    const pins=sample.map(({index})=>({index,position:Array.from(known.slice(index*3,index*3+3))}))
    s.pins=new Map(movePins(pins,new Matrix4(),s.target.matrix).map(p=>[p.index,p.position]))
  }
  function alignPreview(){
    return task('正在对齐头部特征点…',async signal=>{
      const {positionsCm,triangles}=s.target
      const alignment=await alignCustomHead(b,pinList(s),{signal,positionsCm,triangles,...viewOptions(s)})
      signal.throwIfAborted()
      s.target.alignment=alignment;s.mode='aligned'
      say('头部已对齐。缩放 ×'+fmt(alignment.scale,4)+'。')
    })
  }
  function listPoints(){
    return availablePins(customKeypoints,s.align.variant,!!s.target?.head)
  }
  function selectPoint(id){
    s.selected=id;redraw()
  }
  function changePins(fn){
    history.push(new Map(s.pins));if(history.length>72)history.shift()
    fn();changed();redraw()
  }
  function setPin(id,position){
    if(!s.points||s.busy)return
    changePins(()=>s.pins.set(id,Array.from(position)))
    if(!s.fit)say(pointLabel(listPoints().find(k=>k.index===id))+' 已配对。'+(needsPoints()?'至少配对三个点。':'拖动蓝点以调整。'))
  }
  function fileCard(slot,label){
    const f=s[slot],name=f?.fileName||f?.name
    const fileButton=button(name||'选择'+label,()=>open(slot),f?'FileBox':'Plus','scan-file')
    fileButton.title=name||label
    fileButton.setAttribute('aria-label','选择'+label)
    const remove=()=>{if(slot==='file')reset();else{s.head=null;resetPins();rebuild(false)}}
    const subtitle=f?count(f.positions.length/3)+' 个点  ·  '+count(f.triangles.length/3)+' 个三角面':'OBJ 或二进制 glTF'
    return attr(div('scan-card',div('scan-files',fileButton,f&&tool('X','清除'+label,remove)),
      span('scan-meta',subtitle),f&&f.originalPoints>f.positions.length/3&&span('scan-meta','基于 '+count(f.originalPoints)+' 个点的工作副本'),
      f?.primitiveCount>1&&span('scan-meta','使用 '+f.name+' · '+f.primitiveCount+' 个表面中的第 1 个')) ,{'data-scan-slot':slot})
  }
  function inputPanel(){
    const a=s.align,t=s.target
    const variant=choose('输入布局',[['combined','完整角色'],['body','网格部件'],['head','仅头部']],a.variant,v=>{
      if(v===a.variant)return
      if(v==='head'||a.variant==='head'){s.align.height=0;s.align.aligned=false}
      setA('variant',v,false)
    })
    const parts=a.variant==='body'
    const fields=[variant,fileCard('file',onlyHead()?'头部扫描':parts?'身体网格':'角色网格'),parts&&fileCard('head','头部网格')]
    if(!s.file)return fields.concat(info(onlyHead()?'头部扫描会更新面部身份特征，同时保留当前身体、服装和姿势。':parts?'加载身体，并可单独加载头部。两个网格必须位于同一坐标系。':'加载单个合并表面。放松的 A 姿势可提供最清晰的起始状态。'),
      info('密集的 GLB 会使用简化工作副本。分离的服装和头发可能影响贴合。'),
      button('改用 Creator 模板',()=>{close();ctx.conformMesh()},'Scan','link'))
    const unit=s.file.format==='OBJ'||parts&&s.head?.format==='OBJ'
    const autoUnits=t&&a.units==='auto'?'自动 · '+({1:'cm',100:'m',0.1:'mm'})[t.objUnit]:'自动'
    const autoAxis=t&&a.up==='auto'?'自动 · '+t.up.toUpperCase()+' 朝上':'自动'
    const axes=['X','Y','Z'].map((k,i)=>h('label','scan-axis',span('',k),numeric(k+' 偏移量（cm）',a.offset[i],v=>{
      a.offset[i]=v;rebuild()
    },{min:-5000,max:5000})))
    const height=numeric('目标高度（cm）',+(a.height||t?.cm||0).toFixed(3),v=>setA('height',v),{min:0,max:380})
    return fields.concat(
      onlyHead()&&toggle('已对齐到绑定',a.aligned,v=>setA('aligned',v)),
      onlyHead()&&!a.aligned&&button(s.pins.size+' 个配对 · 编辑头部点位',()=>step('Points'),'Pin','link'),
      !onlyHead()&&(!parts||s.head)&&toggle('贴合面部',s.fitFace,v=>{s.fitFace=v;changed();redraw()}),
      reviewCameraPoints(),
      h('h3','','配准'),
      unit&&line('OBJ 单位',select('OBJ 单位',[['auto',autoUnits],...sizes],a.units,v=>setA('units',v),'slim')),
      line('朝上轴',select('朝上轴',[['auto',autoAxis],...upAxes],a.up,v=>setA('up',v),'slim')),
      line('旋转',select('旋转扫描',heading,a.turn,v=>setA('turn',v),'slim')),
      line(parts&&!s.head?'身体高度 · cm':'高度 · cm',div('scan-height',height,tool('RotateCcw','使用文件高度',()=>setA('height',0)))),
      t&&a.height>0&&span('scan-meta','文件高度 '+fmt(t.nativeHeight,2)+' cm · ×'+fmt(t.cm/t.nativeHeight,4)),
      fold('位置与法线',span('scan-meta','偏移量（厘米）'),div('scan-coordinates',axes),
        toggle('反转三角形绕序',a.flipWinding,v=>setA('flipWinding',v))),
      viewFields(s,invalidate),
      info('点击并拖动可旋转视角。右键拖动平移，滚轮缩放。'),
      button('改用 Creator 模板',()=>{close();ctx.conformMesh()},'Scan','link'))
  }
  function pointPanel(){return cameras.pane(pairPanel)}
  function pairPanel(){
    const points=listPoints()
    if(!points.some(p=>p.index===s.selected))s.selected=points[0].index
    const i=points.findIndex(p=>p.index===s.selected),p=points[i],pos=s.pins.get(p.index)
    const move=n=>selectPoint(points[(i+n+points.length)%points.length].index)
    const pick=select('模板特征点',points.map(k=>[String(k.index),(s.pins.has(k.index)?'✓ ':'')+k.name+' · '+pointLabel(k)]),s.selected,v=>selectPoint(+v),'slim')
    const undo=button('撤销点位',()=>{if(history.length){s.pins=history.pop();changed();redraw()}},'Undo2','link')
    const clear=button('全部清除',()=>changePins(()=>s.pins.clear()),'Trash2','link')
    undo.disabled=!history.length;clear.disabled=!s.pins.size
    const coordinates=pos&&div('scan-coordinates',['X','Y','Z'].map((label,k)=>h('label','scan-axis',span('',label),
      numeric(label+' 点位坐标（cm）',+pos[k].toFixed(4),v=>{const next=pos.slice();next[k]=v;setPin(p.index,next)},{min:-100000,max:100000}))))
    const save=button('保存点位',()=>download(JSON.stringify({unit:'cm',keypoints:pinList(s)},null,2),slug(ctx.s.name)+'-points.json','application/json'),'Download','link')
    save.disabled=!s.pins.size
    const load=button('加载点位',async()=>{
      const file=await readFile('.json')
      if(!file)return
      try{
        if(file.size>1e6)throw Error('请选择关键点 JSON 文件。')
        const keys=readPins(await file.text(),points)
        changePins(()=>s.pins=new Map(keys.map(p=>[p.index,p.position])))
      }catch(e){say(e.message,true)}
    },'Upload','link')
    const align=button('预览对齐',alignPreview,'ScanFace','secondary')
    align.disabled=needsPoints()
    const sample=s.file?.known&&onlyHead()?button('加载示例点对',()=>changePins(assignSample),'Pin','link'):null
    return [line('已配对特征点',span('scan-meta',s.pins.size+' / '+points.length)),
      div('scan-stepper',tool('ChevronLeft','上一个特征点',()=>move(-1)),pick,tool('ChevronRight','下一个特征点',()=>move(1))),
      div('scan-even',button('聚焦点位',()=>preview.focusIndex(p.index),'Focus','link'),
        pos?button('取消配对',()=>changePins(()=>s.pins.delete(p.index)),'PinOff','link'):span('scan-meta','未配对')),
      coordinates,info('圆环标记模板。在扫描模型上点击对应位置。拖动蓝点进行调整，或输入厘米坐标。'),
      sample,onlyHead()&&!s.align.aligned&&align,
      onlyHead()&&info('请使用相距较远的点，例如鼻尖、下巴和两侧外眼角。避免三个点共线。'),
      div('scan-even',undo,clear),div('scan-even',load,save),
      pointFields(s,invalidate),viewFields(s,invalidate)]
  }
  function reviewCameraPoints(){
    if(!hasHead()||(!onlyHead()&&!s.fitFace&&s.auto))return false
    const found=cameraSummary(s.viewports)
    if(found.faces||found.curves)return button('查看 '+found.faces+' 个点 · '+found.curves+' 条轮廓',()=>{
      s.space='2d';s.cameraIndex=s.viewports.findIndex(v=>v.landmarks.length||v.curves?.length)
      step('Points')
    },'ScanFace','link')
  }
  function solvePanel(){
    if(onlyHead())return [choose('求解模式',[['auto','自动'],['manual','手动']],s.auto?'auto':'manual',id=>{
      s.auto=id==='auto';changed();redraw()
    }),cameras.solver(),info('仅贴合面部。当前身体保持不变。'),
    reviewCameraPoints(),toggle('贴合时优化顶点',s.refine,v=>{s.refine=v;changed()}),
    !s.auto&&faceFields(s,changed,redraw),
    (!s.auto||s.fit)&&refinementFields(s,()=>changed('refine'),redraw),viewFields(s,invalidate)]
    const check=(label,key,draw=false)=>toggle(label,s[key],v=>{s[key]=v;changed();if(draw)redraw()})
    return [choose('求解模式',[['auto','自动'],['manual','手动']],s.auto?'auto':'manual',id=>{
      s.auto=id==='auto';s.refine=s.auto
      if(s.auto){s.fitFace=true;s.estimateJoints=false}
      changed();redraw()
    }),
    hasHead()&&s.auto&&check('贴合面部','fitFace',true),reviewCameraPoints(),
    !s.auto&&hasHead()&&choose('手动轮次',[['body','身体'],['face','面部'],['both','两者']],s.manualPass,id=>{
      s.manualPass=id;changed();redraw()
    }),
    cameras.solver(),check('贴合目标姿势','fitPose',true),s.fitPose&&s.target.jointRotations&&check('使用 GLB 关节旋转','useRotations'),
    !s.auto&&check('估计手部和足部关节','estimateJoints'),
    check('贴合时优化顶点','refine'),
    info(s.auto?'为此网格布局使用 Creator 调度方案。保存身体前会移除姿势。':'调整每个求解项，每轮包含起始值和结束值。固定权重仅使用起始值。'),
    !s.auto&&(!hasHead()||s.manualPass!=='face')&&manualFields(s,changed,redraw),
    !s.auto&&s.manualPass!=='body'&&hasHead()&&faceFields(s,changed,redraw),
    fold('对齐与约束',!s.auto&&check('贴合前对齐','alignFirst'),check('锁定缩放','lockScale'),check('锁定平移','lockTranslation'),
      check('贴合旋转','fitRotation'),check('焊接重复顶点','weld')),
    (!s.auto||s.fit)&&refinementFields(s,()=>changed('refine'),redraw),viewFields(s,invalidate)]
  }
  function reviewPanel(){
    const result=s.fit,d=result.diagnostics,q=s.distances
    const report=button('下载贴合报告',()=>{
      const {mm,...errors}=q||{}
      const data={file:s.file.fileName||s.file.name,alignment:s.align,
        keypoints:pinList(s),...viewOptions(s),inputPoints:s.file.originalPoints,workingPoints:s.file.positions.length/3,
        ...(onlyHead()?{}:{bodyDelta:s.delta}),
        diagnostics:d,distances:q?{...errors,worstMm:mm[errors.worst],...(onlyHead()?{}:{bodyDelta:1})}:null}
      download(JSON.stringify(data,null,2),slug(ctx.s.name)+'-custom-fit.json','application/json')
    },'Download','link')
    report.disabled=!!s.pending
    if(s.pending)report.title='下载报告前请先更新贴合结果。'
    const row=(name,value)=>line(name,span('scan-measure',fmt(value,2)+' mm'))
    const showErrors=()=>{changeMode('error');preview.focusGap(result.reconstructedPositionsCm,q.worst)}
    const showCoverage=()=>{changeMode('coverage');preview.focusGap(s.target.positionsCm,q.worstScanIndex)}
    const stats=div('scan-stats',row('初始 RMS',d.initial.rmsMm),row('贴合 RMS',d.fit.rmsMm),
      row('最终 RMS',d.reconstructed.rmsMm),d.keypoints?row('特征点 RMS',d.reconstructed.pinRmsMm):null)
    const reverse=q?.reverseGaps
    const pointSection=q?div('scan-stack',h('h3','','独立距离检查'),
      div('scan-stats',row('95 百分位',q.p95),row('最大值',q.mm[q.worst]),
        line('超过 5 mm',span('scan-measure',count(q.above5)+' / '+count(q.count)))),
      button('聚焦最大贴合→扫描间隙',showErrors,'Focus','link'),
      info('重建贴合结果到最近扫描三角面的无符号间隙。即使轮廓贴合，内部表面也可能相距较远。'),
      reverse&&div('scan-stats',row('扫描→贴合 · 95 百分位',reverse.p95Mm),row('采样最大值',reverse.maxMm),
        line('超过 5 mm',span('scan-measure',count(reverse.over5mm)+' / '+count(reverse.samples)))),
      reverse&&button('聚焦最大扫描→贴合间隙',showCoverage,'Focus','link'),
      reverse&&info('对扫描顶点的采样可发现遗漏的肢体。密集区域权重更高。两项间隙检查均使用 100% 身体增量。应用时会保留你的滑块值。')):null
    const field=range('身体增量',s.delta,v=>{
      s.delta=v
      if(s.mode==='coverage')changeMode('overlay')
      else if(!['overlay','result','neutral'].includes(s.mode))changeMode('result')
      else invalidate()
    })
    return [line(onlyHead()?'头部贴合':'身体贴合',span('scan-meta',d.iterations+' 次迭代 · '+fmt(d.elapsedMs/1000,2)+' 秒')),
      stats,cameraReport(d),d.camera&&button('编辑相机点位',()=>{s.space='2d';s.cameraIndex=Math.max(0,s.cameraIndex);step('Points')},'ScanFace','link'),d.faceSolved&&div('scan-stack',h('h3','','面部 · '+d.face.regions+' 个区域'),
        div('scan-stats',row('初始 RMS',d.face.initialMm),row('贴合 RMS',d.face.fitMm))),
      onlyHead()?info('将面部应用到当前身体。姿势和服装保持不变。'):field,!onlyHead()&&info('“增量”用于混合贴合位置与优化后位置。'+(d.faceSolved?'会应用身体和面部。':'保留现有面部，仅应用身体。')+'姿势和服装保持不变。'),pointSection,
      fold('求解轮次',d.passes.map(p=>line(p.stage,span('scan-meta',p.iterations+' 步')))),viewFields(s,invalidate),report]
  }
  function redraw(){
    if(closed)return
    const scroll=tab===s.step?panel.scrollTop:0
    tab=s.step
    const next={Input:inputPanel,Points:pointPanel,Solve:solvePanel,Review:reviewPanel}[tab]()
    panel.replaceChildren(...next.filter(Boolean));panel.scrollTop=scroll
    update()
  }
  async function measure(){
    measurement?.abort()
    const task=measurement=new AbortController(),result=s.fit
    let q=null
    try{q=await measureScan(result.reconstructedPositionsCm,s.target,task.signal,b.triangles)}catch{}
    if(measurement!==task||closed||result!==s.fit)return
    measurement=null;s.distances=q
    if(!q)say('贴合已就绪。无法运行独立距离检查。',true)
    else if(!s.pending&&!s.busy)say('可以检查了。有 '+count(q.above5)+' 个点与扫描模型的距离超过 5 mm。')
    if(tab==='Review')redraw()
    else update()
  }
  async function run(onlyRefine){
    if(!s.target||onlyRefine&&!s.fit)return
    await task(onlyRefine?'正在优化顶点…':'正在开始贴合…',async signal=>{
      const t=s.target,initial=s.fit
      const fitFace=!!hasHead()&&(onlyHead()||(s.auto?s.fitFace:s.manualPass!=='body'))
      const faceOnly=!s.auto&&hasHead()&&s.manualPass==='face'
      const options={variant:t.variant,head:t.head,fitFace,faceSettings:s.auto?undefined:s.faceSettings,autoSolve:s.auto,align:s.alignFirst,fitPose:s.fitPose,estimateJoints:s.estimateJoints,
        keypoints:pinList(s),...viewOptions(s),jointRotations:s.fitPose&&s.useRotations?t.jointRotations:null,
        lockScale:s.lockScale,lockTranslation:s.lockTranslation,fitRotation:s.fitRotation,
        flipWinding:t.flipWinding,weld:s.weld,settings:s.settings,refine:s.refine,refinement:s.auto&&!onlyRefine?undefined:s.refinement,
        preview:true,signal,onProgress(e){
          if(signal.aborted)return
          bar.max=Math.max(1,e.total);bar.value=e.iteration
          say(e.stage+'  ·  '+e.iteration+' / '+e.total+(e.count?'  ·  '+count(e.count)+' 个匹配':''))
          if(e.positionsCm)preview.live(e.positionsCm)
        }}
      if(onlyHead()){
        options.aligned=s.align.aligned
        options.fitFace=true
        options.settings={iterations:0,applyNeckSeamSmoothing:false}
        options.align=true;options.estimateJoints=false;options.jointRotations=null
      }else if(!s.auto&&(!s.alignFirst||faceOnly)&&initial){
        options.initial=fitFace?initial:{gui:initial.gui,scale:initial.scale}
        options.align=false
      }
      if(faceOnly)options.settings={...s.settings,iterations:0}
      s.mode='overlay';update()
      const result=onlyRefine?await refineCustom(b,t.positionsCm,t.triangles,initial,options):await fitCustom(b,t.positionsCm,t.triangles,options)
      signal.throwIfAborted()
      if(!result.reconstructedPositionsCm.every(Number.isFinite)||!result.positions.every(Number.isFinite))throw Error('贴合无效。请检查输入坐标和姿势。')
      clearFit();s.fit=result;s.points=false;s.step='Review';s.mode='result'
      say('贴合完成。正在测量最近表面距离…')
      measure()
    })
  }
  async function commit(){
    if(s.busy||!s.fit||s.pending)return
    await task('正在保存可逆的贴合身份…',async()=>{
      if(onlyHead()){
        if(!s.fit.face)throw Error('面部处理未生成身份特征。')
        await commitConform(ctx,{head:{customFace:s.fit.face}},{isolate:true},say)
        close();return
      }
      await commitCustomBody(ctx,s.fit,s.delta,say)
      close()
    },false)
  }
  say('本地处理。原始文件保留在此设备上。')
  redraw()
  if(first||example)await open('file',first,example)
}
