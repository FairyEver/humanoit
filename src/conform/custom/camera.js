import {customFaceCurves} from './curves.js'
import {customFaceLandmarks} from './presets.js'

const curveNames=new Map(customFaceCurves.map(x=>[x.name,x]))
const byName=new Map(customFaceLandmarks.map(x=>[x.name,x.index]))
function requireView(valid,message){if(!valid)throw new RangeError(message)}
function pair(p){return (Array.isArray(p)||ArrayBuffer.isView(p))&&p.length===2&&p.every(Number.isFinite)}
// UserDefinedWeight() returns the square root. EvaluateLandmarks and
// EvaluateCurves then take the square root again after applying confidence.
const facialWeight=(weight,confidence=1)=>Math.sqrt(Math.sqrt(weight)*confidence)

function dimensions(w,h){
  requireView(Number.isFinite(w)&&w>0&&w<=1e6&&Number.isFinite(h)&&h>0&&h<=1e6,'视口尺寸无效。')
}
/** Return a detached, serializable view. The preview is in scan centimetres.
 * matrixWorld maps those centimetres into the camera scene if needed. */
export function cameraForScan(camera,width,height,{matrixWorld,unitsPerCm=1}={}){
  dimensions(width,height)
  requireView(camera?.isCamera&&Number.isFinite(unitsPerCm)&&unitsPerCm>0,'需要位于扫描空间中的 Three.js 相机。')
  camera.updateWorldMatrix(true,false)
  const m=camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse)
  if(matrixWorld)m.multiply(matrixWorld)
  const a=m.elements.slice()
  for(let i=0;i<12;++i)a[i]*=unitsPerCm
  return {width,height,projectionMatrix:a}
}
/** Project into NDC and top-left-origin image coordinates. */
export function projectScanPoint(view,xyz){
  const {projectionMatrix:m,width,height}=view
  const [x,y,z]=xyz
  const row=i=>m[i]*x+m[i+4]*y+m[i+8]*z+m[i+12]
  const w=row(3)
  if(!(w>0))return null
  const u=row(0)/w,v=row(1)/w
  return {screenPosition:[u,v],position:[(1+u)*width/2,(1-v)*height/2],depth:row(2)/w}
}
// Each native record is a type, template index, target XY, residual factor
// and 4x4 column-major matrix. Pixel records fold calibration into rows 0/1.
export function packViews(views=[],headOnly=false){
  requireView(Array.isArray(views)&&views.length<=64,'最多支持 64 个标定视图。')
  let points=0,vertices=0,joints=0,curveRows=0,curveRays=0,curveCount=0
  const values=[]
  for(const view of views){
    const {width,height,constraints=[],landmarks=[],curves=[],alignCurves=true,curveResampling=5}=view
    requireView(Array.isArray(constraints)&&Array.isArray(landmarks)&&Array.isArray(curves),'视口约束无效。')
    const mat=view.projectionMatrix?.elements??view.projectionMatrix
    requireView(mat?.length===16&&mat.every(v=>Number.isFinite(v)&&Math.abs(v)<=1e9),'相机投影矩阵无效。')
    requireView(points+joints+vertices+constraints.length+landmarks.length<=8192,'每次贴合最多 8,192 个相机点。')
    const identity=mat.every((v,i)=>Math.abs(v-(i%5===0?1:0))<1e-6)
    for(const {index,isJoint=false,screenPosition:xy,weight=1} of constraints){
      requireView(Number.isInteger(index)&&index>=0&&index<(isJoint?342:headOnly?24049:54412),'投影的关节或顶点索引无效。')
      requireView(pair(xy)&&xy.every(v=>Math.abs(v)<=10),'身体点请使用归一化屏幕坐标。')
      requireView(weight>=0&&weight<=1e5&&Number.isFinite(weight),'投影点权重无效。')
      if(identity||weight===0)continue
      values.push(isJoint?1:0,index,...xy,weight,...mat)
      if(isJoint)++joints
      else ++vertices
    }
    if(landmarks.length||curves.length){
      dimensions(width,height)
      const calibrated=Float32Array.from(mat)
      for(let j=0;j<16;j+=4){
        calibrated[j]=width*(mat[j]+mat[j+3])*0.5
        calibrated[j+1]=height*(mat[j+3]-mat[j+1])*0.5
      }
      const seen=new Set()
      for(const {name,index=byName.get(name),position:xy,confidence=1,weight=1} of landmarks){
        requireView(Number.isInteger(index)&&index>=0&&index<24049&&!seen.has(index),'面部标志点重复或无效。')
        requireView(!name||byName.get(name)===index,'面部标志点与其模板索引不匹配。')
        requireView(pair(xy)&&xy.every(v=>Math.abs(v)<1e7),'面部标志点请使用像素坐标。')
        requireView(Number.isFinite(confidence)&&confidence>=0&&confidence<=1&&Number.isFinite(weight)&&weight>=0&&weight<=1e4,
          '标志点置信度或权重无效。')
        seen.add(index)
        if(weight===0||confidence===0)continue
        values.push(2,index,...xy,facialWeight(weight,confidence),...calibrated)
        ++points
      }
      requireView(Number.isInteger(curveResampling)&&curveResampling>=1&&curveResampling<=10,'曲线重采样无效。')
      const used=new Set()
      for(const {name,points:xy,confidence=1,confidences,weight=1} of curves){
        const def=curveNames.get(name)
        requireView(def&&!used.has(name),'面部曲线重复或无效。')
        used.add(name)
        requireView(Array.isArray(xy)&&xy.length>=2&&xy.length<=2048,'每条曲线请使用 2 到 2,048 个采样点。')
        requireView(Number.isFinite(confidence)&&confidence>=0&&confidence<=1&&Number.isFinite(weight)&&weight>=0&&weight<=1e4,
          '曲线置信度或权重无效。')
        requireView(!confidences||confidences.length===xy.length,'每个曲线采样点都需要置信度。')
        if(weight===0||confidence===0)continue
        let rays=0,good=false
        const samples=[]
        for(const [i,p] of xy.entries()){
          requireView(pair(p)&&p.every(v=>Math.abs(v)<1e7),'曲线点请使用像素坐标。')
          const c=confidences?.[i]??1
          requireView(Number.isFinite(c)&&c>=0&&c<=1,'曲线采样点置信度无效。')
          if(c>0&&i<def.indices.length)++rays
          samples.push(...p,c*confidence)
          if(Math.fround(p[0])!==Math.fround(xy[0][0])||Math.fround(p[1])!==Math.fround(xy[0][1]))good=true
        }
        requireView(good,'请使用至少两个不同的曲线点。')
        if(!rays&&!samples.some((v,i)=>i%3===2&&v>0))continue
        const flags=(curveResampling<<2)|(alignCurves?2:0)|(def.loop?1:0)
        // Header followed by integral mesh indices, then x,y,confidence
        // samples. Padding keeps every record 21 floats for the worker ABI.
        values.push(3,def.indices.length,xy.length,flags,facialWeight(weight),...calibrated,...def.indices,...samples)
        while(values.length%21)values.push(0)
        curveRows+=def.indices.length
        if(alignCurves)curveRays+=rays
        ++curveCount
        requireView(curveRows<=8192&&values.length<=8192*21,'轮廓采样点数量超出上限。')
      }
    }
    requireView(values.length<=8192*21,'每次贴合最多 8,192 条相机记录。')
  }
  return {points,joints,vertices,curveCount,curveRows,curveRays,values:Float32Array.from(values)}
}
