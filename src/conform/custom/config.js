// Body and optional face solve options for 3D scan targets.
// Image landmarks and viewport constraints belong to the camera workflow.
import {faceVertexCount,controlGroups,pipelines,maskNames} from './presets.js'
import {packViews} from './camera.js'

export const customDefaults=Object.freeze({
  iterations:13, icp:70, icpEnd:70, icpCurve:0, icpTol:50, icpTolEnd:50, icpTolCurve:0,
  normalCompat:0.8, normalCompatEnd:0.8, normalCompatCurve:0, keypoint:1,keypointEnd:1,keypointCurve:0,
  regGlobal:0.682, regGlobalEnd:0.682, regGlobalCurve:0, regLocal:1,regLocalEnd:1,regLocalCurve:0,
  regProportions:1,regProportionsEnd:1,regProportionsCurve:0, regPose:2,regPoseEnd:0.5,regPoseCurve:1,
  joint2D:0,joint2DEnd:0,joint2DCurve:0, landmark2D:0.557,landmark2DEnd:0,landmark2DCurve:1,
  poseChain:2, symmetry:false, applyNeckSeamSmoothing:true, seamIterations:3, seamLaplacian:1.5, seamRings:12
})
export const refinementDefaults=Object.freeze({
  iterations:5,vertexWeight:0.5,keypoint:0,laplacian:0.8,strain:0.135,bending:0,vertexReg:0.003,icpTol:5.95,landmark2D:0
})
export const faceDefaults=Object.freeze({
  iterations:7,icp:30,icpEnd:30,icpCurve:0,icpTol:30,icpTolEnd:30,icpTolCurve:0,
  normalCompat:0.8,normalCompatEnd:0.8,normalCompatCurve:0,keypoint:10,keypointEnd:10,keypointCurve:0,
  modelRegularization:10,modelRegularizationEnd:10,modelRegularizationCurve:0,
  patchSmoothness:1,patchSmoothnessEnd:1,patchSmoothnessCurve:0,lmDamping:0.01,
  landmark2D:0.2,landmark2DEnd:0.2,landmark2DCurve:0
})
export const cameraScheduleKeys=Object.freeze(['joint2D','landmark2D'])
export const faceScheduleKeys=Object.freeze(['icp','icpTol','normalCompat','keypoint','modelRegularization','patchSmoothness'])
export const scheduleKeys=Object.freeze(['icp','icpTol','normalCompat','keypoint','regGlobal','regLocal','regProportions','regPose'])
export function schedule(values,i,t){
  const a=values[i],b=values[i+1],curve=values[i+2]
  if(curve===0)return a
  if(curve===3&&a>0&&b>0)return a*(b/a)**t
  return a+(b-a)*(curve===2?t*t:t)
}

export function check(ok,message){if(!ok)throw new RangeError(message)}
function bounded(name,value,max,integer=false){
  check(Number.isFinite(value)&&value>=0&&value<=max&&(!integer||Number.isInteger(value)),'自定义网格设置无效：'+name+'。')
  return value
}
function checkVariant(v){check(v==='body'||v==='combined','自定义身体需要 body 或 combined 目标。')}
function bounds(p,start=0){
  check(p&&p.length>=9&&p.length<=2400000&&p.length%3===0,'需要 3 到 800,000 个以厘米为单位的 XYZ 点。')
  const box=[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity]
  for(let i=3*start;i<p.length;++i){
    const x=p[i],axis=i%3
    check(Number.isFinite(x)&&Math.abs(x)<=100000,'自定义网格坐标无效。请使用厘米和 Y 轴向上的坐标系。')
    if(x<box[axis])box[axis]=x
    if(x>box[axis+3])box[axis+3]=x
  }
  check(box[4]-box[1]>=1e-4,'网格没有可用的垂直范围。')
  return box
}
// Translation is the world-space
// displacement *after* applying scale. Pins intentionally do not enter this.
export function alignCustom(b,positionsCm,{variant='combined',head}={}){
  checkVariant(variant)
  check(b?.base?.length===54412*3,'对齐自定义网格前请先选择 5.9 身体绑定。')
  const src=bounds(b.base,variant==='body'&&!head?faceVertexCount:0),dst=bounds(positionsCm)
  if(head){
    const above=bounds(head.positionsCm)
    for(let i=0;i<3;++i){dst[i]=Math.min(dst[i],above[i]);dst[i+3]=Math.max(dst[i+3],above[i+3])}
  }
  const f=Math.fround
  const scale=f(f(dst[4]-dst[1])/f(src[4]-src[1]))
  const translationCm=Float32Array.from([0,1,2],i=>i===1?dst[i]-f(scale*src[i]):f(0.5*f(dst[i]+dst[i+3]))-f(0.5*scale*f(src[i]+src[i+3])))
  const aligned=new Float32Array(b.base.length)
  for(let i=0;i<aligned.length;++i)aligned[i]=scale*b.base[i]+translationCm[i%3]
  return {scale,translationCm,positionsCm:aligned}
}

export function geometry(positionsCm,triangles){
  bounds(positionsCm)
  check(triangles&&triangles.length%3===0&&triangles.length>=3&&triangles.length<=4800000,
    '请提供自定义网格的索引三角形。')
  const n=positionsCm.length/3
  for(let i=0;i<triangles.length;++i){
    const k=triangles[i]
    check(Number.isInteger(k)&&k>=0&&k<n,'自定义三角形使用了无效的顶点。')
  }
  return {positions:Float32Array.from(positionsCm),triangles:Int32Array.from(triangles)}
}

export function pins(list=[]){
  check(Array.isArray(list)&&list.length<=54412,'每个固定顶点需要一个目标。')
  const seen=new Set(),values=new Float32Array(list.length*4)
  for(const [i,item] of list.entries()){
    const {index,position}=item||{}
    check(Number.isInteger(index)&&index>=0&&index<54412&&!seen.has(index),'模板固定点重复或无效。')
    check(position?.length===3&&Array.from(position).every(x=>Number.isFinite(x)&&Math.abs(x)<=100000),
      '固定点位置无效。请提供 Y 轴向上、以厘米为单位的 XYZ。')
    values[4*i]=index;values.set(position,4*i+1);seen.add(index)
  }
  return values
}
function packFace(rows){
  check(Array.isArray(rows)&&rows.length===22,'需要 22 个已保存的面部区域。')
  const packed=[]
  for(const row of rows){
    check(row&&row.length>8&&row.length<=136&&row.every(x=>Number.isFinite(x)&&Math.abs(x)<500),
      '已保存的面部区域无效。')
    check(row[0]>=0.1&&row[0]<=5&&Math.abs(Math.hypot(...row.slice(4,8))-1)<0.0005,
      '已保存的面部变换无效。')
    packed.push(...row.slice(0,8),row.length-8,...row.slice(8))
  }
  check(packed.length===1198+9*22,'已保存的面部模式数量无效。')
  return Float32Array.from(packed)
}
function importedRotations({jointRotations,jointRotationsRad}){
  if(!jointRotations&&!jointRotationsRad)return null
  check(!(jointRotations&&jointRotationsRad),'请提供世界空间四元数或局部欧拉角。')
  const width=jointRotations?4:3,values=jointRotations||jointRotationsRad
  check(values.length===342*width&&values.every(Number.isFinite),'需要按绑定顺序排列的 342 个有限关节旋转值。')
  const out=Float32Array.from(values)
  check(out.every(Number.isFinite),'关节旋转无效。')
  if(width===4)for(let i=0;i<out.length;i+=4){
    const norm=Math.hypot(...out.subarray(i,i+4))
    check(norm>1e-6,'某个关节旋转的长度为零。')
    for(let k=i;k<i+4;++k)out[k]/=norm
  }
  return out
}
function bodyStep(s,options){
  const p=s.settings,active=new Float32Array(580)
  if(s.active){for(const i of controlGroups[s.active])active[i]=1}
  else active.fill(1)
  if(options.fitPose===false||options.jointRotations||options.jointRotationsRad)active.fill(0,450)
  if(options.lockTranslation)active.fill(0,444,447)
  if(options.fitRotation===false)active.fill(0,447,450)
  const values=[bounded('iterations',p.iterations,100,true),bounded('poseChain',p.poseChain,100),+(s.lockScale||!!options.lockScale),+!!p.symmetry]
  for(const k of scheduleKeys){
    const max=k==='normalCompat'?1:10000
    values.push(bounded(k,p[k],max),bounded(k+'End',p[k+'End']??p[k],max),bounded(k+'Curve',p[k+'Curve']??0,3,true))
  }
  return {...s,values:new Float32Array([...values,...active])}
}
function faceStep(s,options){
  const p={...s.settings,...options.faceSettings}
  const values=[bounded('face iterations',p.iterations,100,true),bounded('lmDamping',p.lmDamping,100)]
  for(const k of faceScheduleKeys){
    const max=k==='normalCompat'?1:10000
    values.push(bounded(k,p[k],max),bounded(k+'End',p[k+'End']??p[k],max),bounded(k+'Curve',p[k+'Curve']??0,3,true))
  }
  return {...s,values:Float32Array.from(values)}
}
function refineStep(s,options){
  const p={...s.settings,...options.refinement}
  return {...s,values:Float32Array.from(['iterations','vertexWeight','keypoint','laplacian','strain','vertexReg','icpTol','bending']
    .map(k=>bounded(k,p[k],k==='iterations'?100:1000,k==='iterations')))}
}
function seamStep(s){
  return {...s,values:Float32Array.of(bounded('seamIterations',s.seamIterations,100,true),bounded('seamLaplacian',s.seamLaplacian,2),
    bounded('seamRings',s.seamRings,100,true),bounded('seamLockSide',s.seamLockSide??0,2,true))}
}
function viewSchedule(s,options){
  const block=s.kind===1?options.faceSettings:s.kind===4?options.refinement:null
  const camera=s.kind===0?options.cameraSettings:null
  const p={...s.settings,...block,...camera}
  // The native body stages start and end this term at zero. An explicit
  // override enables it for the entire requested sequence of body passes.
  if(camera?.joint2D!==undefined){
    p.joint2DEnd=camera.joint2DEnd??p.joint2D
    p.joint2DCurve=camera.joint2DCurve??0
  }
  const weights=[]
  for(const key of cameraScheduleKeys){
    const v=bounded(key,p[key]??0,10000)
    weights.push(v,bounded(key+'End',p[key+'End']??v,10000),bounded(key+'Curve',p[key+'Curve']??0,3,true))
  }
  // Refine uses UpdateLandmarkConstraintsConfig with the body's template
  // defaults. Face and body set the inner factor from the stage start.
  return Float32Array.from([...weights,s.kind===4?customDefaults.landmark2D:weights[3]])
}
export function prepareFit(b,positionsCm,triangles,options={}){
  const {variant='combined',head,autoSolve=true,refine=autoSolve,settings,initial}=options
  const headOnly=variant==='head'
  if(!headOnly)checkVariant(variant)
  check(!headOnly||!head,'请仅提供一次独立头部。多个表面请使用 combined 目标。')
  const target=geometry(positionsCm,triangles)
  const second=head?geometry(head.positionsCm,head.triangles):null
  check(!second||target.positions.length+second.positions.length<=2400000,'两个网格合计最多使用 800,000 个点。')
  const keypoints=pins(options.keypoints),angles=importedRotations(options)
  const views=packViews(options.viewports,headOnly)
  check(!(variant==='body'&&!second&&(views.points||views.curveRows)),'面部标志点需要头部表面。')
  const start=new Float32Array(581)
  start[580]=1
  if(!autoSolve&&initial){
    check(initial.gui?.length===580&&initial.gui.every(x=>Number.isFinite(x)&&Math.abs(x)<1e5),'起始控制值无效。')
    start.set(initial.gui);start[580]=initial.scale??1
  }
  const alignHead=headOnly&&!options.aligned&&(autoSolve||options.align===true)
  if(headOnly){
    check(!!options.aligned||!!alignHead||(!autoSolve&&!!initial),
      '请从 3 个已匹配的头部点开始，或为已对齐的头部提供 aligned:true。')
    if(alignHead){
      check(keypoints.length>=12||views.points+views.curveRays>=3,'请在头部放置至少 3 个匹配点，或使用 combined 扫描。')
      start.fill(0,444,450);start[580]=1
    }
    for(let i=0;i<keypoints.length;i+=4)check(keypoints[i]<faceVertexCount,'单头部扫描时，请将所有固定点放在头部上。')
  }else if(autoSolve||options.align===true){
    const a=alignCustom(b,positionsCm,{variant,head})
    start.fill(0,444,450)
    for(let i=0;i<3;++i)start[444+i]=Math.fround(a.translationCm[i]/a.scale)/100
    start[580]=a.scale
  }
  check(start[580]>0.05&&start[580]<10,'请检查网格比例。自定义贴合器需要厘米单位。')
  const manual={...customDefaults,...settings}
  const pipeline=second?'head_body':variant
  const solveFace=!!(options.fitFace??headOnly)&&pipeline!=='body'&&options.faceSettings?.iterations!==0
  check(!headOnly||solveFace||initial?.face,'仅头部贴合需要面部求解或已有的贴合头部。')
  const keep=!autoSolve&&initial
  const faceSeed=keep&&solveFace&&initial.face?.templateFit?packFace(initial.face.templateFit):null
  const saved=(a,n)=>{
    if(!keep||!a)return null
    check(a.length===3*n&&a.every(x=>Number.isFinite(x)&&Math.abs(x)<10000),'先前的扫描偏移无效。')
    return Float32Array.from(a)
  }
  const priorFace=saved(initial?.faceDeltaCm,faceVertexCount)
  const priorSeam=initial?.diagnostics?.neckSeam?saved(initial?.seamDeltasCm,54412):null
  const steps=autoSolve?pipelines[pipeline]:[
    {kind:0,name:'BODY',mask:-1,settings:manual},
    ...(manual.iterations&&manual.applyNeckSeamSmoothing?[{...manual,kind:3,name:'AdaptNeck',mask:-1}]:[]),
    ...(solveFace?[{kind:1,name:'Face',mask:-1,settings:faceDefaults}]:[]),
    ...(solveFace&&manual.applyNeckSeamSmoothing?[{...manual,kind:3,name:'AdaptNeck',mask:-1}]:[]),
    {kind:4,name:'Refine',mask:maskNames.indexOf(pipeline==='body'?'body_only':'full_refinement'),settings:refinementDefaults}
  ]
  const stages=[]
  for(const s of steps){
    if(s.kind===0&&s.settings.iterations!==0)stages.push(bodyStep(s,options))
    if(s.kind===1&&solveFace)stages.push(faceStep(s,options))
    if(s.kind===4&&refine&&(options.refinement?.iterations??s.settings.iterations)!==0)stages.push(refineStep(s,options))
    if(s.kind===3&&s.seamIterations!==0)stages.push(seamStep(s))
  }
  check(stages.some(s=>s.kind===0||s.kind===1||s.kind===4),'请启用求解或细化通道。')
  if(views.values.length)for(const stage of stages)stage.camera=viewSchedule(stage,options)
  check(stages.some(s=>s.kind===4||(s.kind===0&&s.settings.icp>0)||(s.kind===1&&s.values[2]>0))||keypoints.length>0||views.values.length>0,'请放置固定点或启用表面匹配。')
  return {target,second,keypoints,start,stages,pipeline,variant:second?'combined':variant,angles,preview:!!options.preview,solveFace,faceSeed,priorFace,priorSeam,alignHead,views,
    alignBody:!headOnly&&(autoSolve||options.align===true),weld:options.weld!==false,flip:!!options.flipWinding,autoSolve:!!autoSolve}
}
