import {directory,Reader,Writer,requireDNA} from '../../dna/format.js'
import {skinForShape} from '../../posing/skin.js'
import {writePosedTargets} from './posed-rbf.js'

const f=Math.fround,rad2deg=f(180/Math.PI),bones=342
function check(array,n,label){
  requireDNA(array instanceof Float32Array&&array.length===n&&array.every(Number.isFinite),'缺失或无效：'+label+'。')
}

// The bundled 72 joint groups have disjoint output rows. Compute M*c_0 in
// the original units and subtract that row's constant from every column.
// The legacy posed path intentionally does not multiply translation rows
// by the character's uniform scale.
function recenter(bytes,c,centerRotations){
  const r=new Reader(bytes)
  requireDNA(r.u16()===0,'PSD 控制值异常。')
  for(let i=0;i<9;i++)r.expect(0,'条件控制')
  requireDNA(r.u16()===9*bones&&r.u16()===390,'无法识别关节组矩阵。')
  r.expect(72,'关节组')
  const ids=()=>Array.from({length:r.u32()},()=>r.u16())
  const seen=new Uint8Array(9*bones)
  for(let i=0;i<72;i++){
    const lods=ids(),inputs=ids(),outputs=ids()
    requireDNA(lods.length===4&&lods[0]===outputs.length&&inputs.every(v=>v>=176&&v<391),'组布局无效。')
    r.expect(inputs.length*outputs.length,'矩阵系数')
    const weights=inputs.map(j=>c[j-176])
    const sum=weights.reduce((s,v)=>f(s+v),0)
    const matrix=r.p
    const row=new Float32Array(inputs.length)
    for(const id of outputs){
      requireDNA(id<seen.length&&!seen[id],'姿势输出行重叠。')
      seen[id]=1
      const unit=id%9>=3&&id%9<6?rad2deg:1,start=r.p
      let correction=0
      for(let k=0;k<inputs.length;k++){
        row[k]=f(r.float()/unit)
        correction=f(correction+f(row[k]*weights[k]))
      }
      requireDNA(sum>1e-6||Math.abs(correction)<1e-4,'静止状态下无法解析校正值。')
      const shift=sum>1e-6?f(-correction/sum):0
      for(let k=0;k<inputs.length;k++){
        const v=f(f(row[k]+shift)*unit)
        requireDNA(Math.abs(v)<1e4,'姿势校正值无效。')
        r.view.setFloat32(start+4*k,v)
      }
    }
    centerRotations?.(r.view,matrix,outputs,inputs,weights)
    ids()
  }
}

/**
 * StateToDna(combined=true,usePosedJoints=true) for a completed custom scan.
 * The scan frame stays in Y-up centimetres. Do not use the editor's neutral
 * floor correction, remap to a second pose, or add a Humanoit project payload.
 */
export async function exportPosedBodyDNA(b,fit,name='自定义姿势',{compensate=false}={}){
  requireDNA(fit?.variant==='body'||fit?.variant==='combined','导出姿势前请先贴合身体或完整扫描模型。')
  check(fit.posedPositionsCm,3*54412,'姿势表面')
  check(fit.posedJointsCm,3*bones,'姿势关节')
  check(fit.posedRotations,4*bones,'姿势旋转')
  check(fit.posedDefinition,6*bones,'姿势局部变换')
  check(fit.posedTargets,1144,'姿势目标')
  check(fit.posedActivations,215,'姿势激活值')
  check(fit.gui,580,'自定义贴合控制值')
  requireDNA(b?.poseSkin,'需要与体型相关的身体皮肤档案。')
  const globals=fit.gui.slice(429,444)
  const frame={globals,skin:skinForShape(b)(globals),
    restPositions:fit.posedPositionsCm.map(x=>x*.01),
    restJoints:fit.posedJointsCm.map(x=>x*.01),restRotations:fit.posedRotations.slice()}
  // Keep StateToDna's affine inverse and Euler branch, including near
  // singularities which cannot be recovered from the display quaternions.
  const local=new Writer(6*(4+4*bones))
  local.xyz(fit.posedDefinition.subarray(0,3*bones))
  local.xyz(fit.posedDefinition.subarray(3*bones))
  const targets=fit.posedTargets.slice(),activations=fit.posedActivations.slice()
  const {exportBodyDNA}=await import('../../dna/index.js')
  const bytes=await exportBodyDNA(b,frame,{variant:'combined',name,includeMetadata:false})
  const {layers}=directory(bytes),definition=layers.get('defn').payload
  if(!compensate)definition.set(local.result(),definition.length-local.p)
  writePosedTargets(layers.get('rbfb').payload,targets)
  const extension=compensate?await import('./compensate.js'):null
  const weights=extension?await extension.restWeights(layers):activations
  recenter(layers.get('bhvr').payload,weights,extension?.centerRotations)
  return bytes
}
