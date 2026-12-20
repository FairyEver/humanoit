import {Quaternion,Vector3} from 'three'
import {addRotation,principalQuaternion} from '../conform/alignment.js'
import {createSculpt} from './sculpt.js'
import {readHead,HEAD} from './archive.js'
import {bindFaceModel} from '../conform/face-projection.js'

// Each region stores a scale, a millimetre translation, an xyzw rotation,
// and its shape coefficients. Edits change only the coefficient blocks.
export const dmtParams=1198+22*8
export function packRegions(state){
  const packed=new Float32Array(dmtParams)
  let i=0
  for(const {scale,translation,quaternion,weights} of state){
    packed[i]=scale
    packed.set(translation,i+1)
    quaternion.toArray(packed,i+4)
    packed.set(weights,i+8)
    i+=weights.length+8
  }
  if(state.length!==22||i!==dmtParams||!packed.every(Number.isFinite))throw Error('无效的面部状态。')
  return packed
}
export function encodeMarkers(markers){
  const map=new Map(markers.map((m,i)=>[m.id,i]))
  const layout=new Int32Array(markers.length*2)
  if(!markers.length||markers.length>512)throw Error('请选择 1 到 512 个面部标记点。')
  for(const [i,m] of markers.entries()){
    const other=map.get(m.mirror)
    if(other===undefined||markers[other].mirror!==m.id)throw Error('缺少与 '+m.label+' 匹配的标记点。请恢复标记点布局。')
    layout[2*i]=m.vertex;layout[2*i+1]=other
  }
  return layout
}
// A marker can straddle rotated patches. Bring its drag into their mean
// local frame before constraining motion on the symmetry plane.
function landmarkDelta(db,state,mark,delta,settings){
  const moment=new Float64Array(16)
  let scale=0
  for(const p of db.patches){
    const row=p.row[mark.vertex]
    if(row<0)continue
    const weight=p.weights[row],t=state[p.index]
    addRotation(moment,t.quaternion,weight)
    scale+=weight*t.scale
  }
  const local=new Vector3(...delta).applyQuaternion(principalQuaternion(moment).conjugate())
  if(settings.symmetry&&mark.id===mark.mirror)local.x=0
  return local.multiplyScalar(scale*.1).toArray()
}

export function createDmt(db){
  const sculpt=createSculpt(db,landmarkDelta)
  function solve(pairs,params,ops,settings={}){
    if(!pairs.length||pairs.length%2||pairs.length>1024||ops.length%5||ops.length>5*2048||
      params.length!==dmtParams||!params.every(Number.isFinite)||!ops.every(Number.isFinite))throw Error('无效的面部操作指令。')
    const markers=Array.from({length:pairs.length/2},(_,i)=>{
      const vertex=pairs[2*i],mirror=pairs[2*i+1]
      if(!Number.isInteger(vertex)||vertex<0||vertex>=HEAD||!Number.isInteger(mirror)||mirror<0||
        mirror>=pairs.length/2||pairs[2*mirror+1]!==i)throw Error('无效的面部标记点。')
      return {id:i,vertex,mirror}
    })
    const result=Float32Array.from(params)
    let k=0
    const state=db.patches.map(({modes})=>{
      const scale=result[k],quaternion=new Quaternion().fromArray(result,k+4)
      const weights=result.subarray(k+8,k+8+modes)
      k+=8+modes
      return {scale,quaternion,weights}
    })
    if(k!==result.length)throw Error('无效的面部状态。')
    // Apply successive edits in order so each gesture respects the limit
    // reached by the previous one. Each pair shares a single linear solve.
    for(let i=0;i<ops.length;i+=5){
      const mark=markers[ops[i]]
      if(!mark)throw Error('无效的面部标记点。')
      const x=ops[i+1],y=ops[i+2],z=ops[i+3],symmetric=!!ops[i+4]
      const opposite=markers[mark.mirror]
      const targets=new Map([[mark.vertex,[x,y,z]]])
      if(symmetric&&mark!==opposite)targets.set(opposite.vertex,[-x,y,z])
      sculpt(state,markers,targets,{...settings,symmetry:symmetric})
    }
    if(!result.every(Number.isFinite))throw Error('无效的面部编辑。')
    return result
  }
  function forward(state,markers,ops,settings){
    if(!ops.length)return
    const result=solve(encodeMarkers(markers),packRegions(state),ops,settings)
    let k=0
    for(const patch of state){
      k+=8
      patch.weights.set(result.subarray(k,k+patch.weights.length))
      k+=patch.weights.length
    }
  }
  return {solve,forward}
}
export async function loadDmt(){
  const {readFaceFitModel}=await import('../conform/face-fit-model.js')
  const [db,model]=await Promise.all([readHead(),readFaceFitModel()])
  return createDmt(bindFaceModel(db,model))
}
