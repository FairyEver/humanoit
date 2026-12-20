import {nativeIdentity} from './library.js'
import {HEAD} from './archive.js'
const regionNames={
  skullTop:'头顶',skullSide:'太阳穴',skullBack:'后脑',forhead:'眉弓',
  forheadTop:'额头',cheekbone:'颧骨',cheek:'脸颊',eye:'眼睛',ear:'耳朵',
  mouth:'嘴部',chin:'下巴',jaw:'下颌',nose:'鼻子',neck:'颈部'
}
const features={
  2879:'下唇',2909:'上唇',2935:'鼻梁',2949:'额头',2982:'下巴下方',
  2988:'喉部',3022:'枕部',3027:'上后颈',3033:'后颈',3121:'下唇轮廓',
  3667:'笑纹',3891:'外眼角',4019:'内眼角',4050:'上眼睑',
  4384:'耳垂',5111:'颧骨',5117:'眉头',5118:'眉尾',5120:'眉峰',
  5239:'额侧',5339:'下颌角',5369:'脸颊',5542:'下巴宽度',6099:'上唇轮廓',
  6135:'嘴角',6405:'唇线',7518:'外眼睑褶',7547:'内眼睑褶',
  7636:'下眼睑',8020:'下耳轮',8143:'上耳轮',9819:'鼻根',9921:'颧弓',
  10731:'颅宽',10985:'下颌线',11424:'鼻翼',11754:'颈宽',
  12691:'唇闭合处',16044:'眉间',16642:'头顶',16958:'下巴尖',17088:'鼻尖',
  17148:'鼻底',22111:'耳屏',22588:'鼻侧壁',23051:'太阳穴',23251:'枕宽'
}
const title=id=>regionNames[id.replace(/_[LR]$/,'')]||id
const suffix=id=>id.endsWith('_L')?' · 左':id.endsWith('_R')?' · 右':''
const other=id=>id.endsWith('_L')?id.slice(0,-1)+'R':id.endsWith('_R')?id.slice(0,-1)+'L':id

// Like the native editor, average the measured bounds with their reflection.
// Positions are offsets from patch centres in millimetres here.
function limits(db,p){
  const a=db.bounds[p.index],b=db.bounds[db.byName[other(p.id)].index]
  function side(k,rot){
    return a[k].map((v,i)=>{
      const flip=(i===0)!==rot
      const q=flip?-b[k^1][i]:b[k][i]
      const result=(v+q)*.5
      return rot?result:(result-p.origin[i])*10
    })
  }
  return {min:side(0,false),max:side(1,false),minRotation:side(2,true),maxRotation:side(3,true),
    minScale:(a[4]+b[4])*.5,maxScale:(a[5]+b[5])*.5}
}
export function markerSet(db){
  const gizmos=[]
  for(const p of db.patches){
    const vertex=db.markers['gizmo_'+p.id]
    p.mirror=other(p.id)
    p.limits=limits(db,p)
    if(vertex===undefined)continue
    gizmos.push({id:p.id,vertex,label:title(p.id)+suffix(p.id),mirror:p.mirror,region:p.id,limits:p.limits})
  }
  const base=Object.entries(db.markers).filter(([name])=>name.startsWith('landmark_')).sort(([a],[b])=>a.localeCompare(b))
  const original=new Map(base.map(([id,v])=>[v,id]))
  let key,cache
  function markers({preset,added=[],removed=[],symmetry=true,pairedLayout=false}={}){
    symmetry=symmetry||pairedLayout
    const template=nativeIdentity(db,preset)
    const next=JSON.stringify([template?.id,added,removed,symmetry])
    if(next===key)return cache
    const ids=template?new Map(template.markers.map(v=>[v,original.get(v)||'vertex_'+v])):new Map(original)
    function add(v){
      if(!Number.isInteger(v)||v<0||v>=HEAD)return
      // A removed built-in point can be added again. The editor appends it
      // to the current list. The DMT matrix and .face use this order.
      ids.delete(v)
      ids.set(v,original.get(v)||'vertex_'+v)
    }
    for(const item of added){
      const v=Number(item?.vertex??item)
      add(v)
      if(symmetry)add(db.mirror[v])
    }
    const omit=new Set(removed.map(String))
    const out=[]
    for(const [vertex,id] of ids){
      const opposite=db.mirror[vertex]
      const mirror=ids.get(opposite)
      if(omit.has(id)||omit.has(String(vertex))||(symmetry&&(omit.has(mirror)||omit.has(String(opposite)))))continue
      const region=db.patches[db.strongest[vertex]].id
      const side=opposite===vertex?'':db.native[3*vertex]>0?' · 左':' · 右'
      const name=features[vertex]||features[opposite]||title(region)+' '+vertex
      out.push({id,vertex,mirror,region,label:name+side,custom:!original.has(vertex)})
    }
    key=next;cache=out
    return out
  }
  const keyFor=v=>original.get(v)||'vertex_'+v
  function pair(v){
    if(!Number.isInteger(v)||v<0||v>=HEAD||db.mirror[v]>=HEAD||db.mirror[db.mirror[v]]!==v)throw Error('请在可编辑的面部区域选择一点。')
    const other=db.mirror[v]
    return v===other?[v]:[v,other]
  }
  function writeLayout(h,v,add){
    const both=pair(v),current=markers(h)
    if(add===current.some(m=>m.vertex===v))return false
    if(add&&current.length+both.length>512)throw Error('请先移除另一个标记点，再添加此对称点。')
    const keys=both.flatMap(id=>[String(id),keyFor(id)])
    h.pairedLayout=true
    h.added=(h.added||[]).filter(x=>!both.includes(Number(x?.vertex??x)))
    h.removed=(h.removed||[]).filter(x=>!keys.includes(String(x)))
    if(add)h.added.push(v)
    else{
      h.removed.push(...both.map(keyFor))
      h.pins=(h.pins||[]).filter(id=>!keys.includes(id))
    }
    return true
  }
  return {gizmos,landmarks:markers(),markers,writeLayout}
}

export function measurements(db){
  const points=db.points
  const gauges=[
    ['headWidth','头宽',10731,16739],
    ['faceHeight','额头至下巴',2949,16958],
    ['cheekWidth','颧骨宽度',9921,15919],
    ['jawWidth','下颌宽度',5339,2268],
    ['innerEyes','内眼角间距',points.pt_eye_corner_inner_l,points.pt_eye_corner_inner_r],
    ['outerEyes','外眼角间距',points.pt_eye_corner_outer_l,points.pt_eye_corner_outer_r],
    ['eyeWidthL','眼睛宽度 · 左',points.pt_eye_corner_inner_l,points.pt_eye_corner_outer_l],
    ['eyeWidthR','眼睛宽度 · 右',points.pt_eye_corner_inner_r,points.pt_eye_corner_outer_r],
    ['noseLength','鼻梁至鼻尖',2935,17088],
    ['noseWidth','鼻宽',11424,17468],
    ['mouthWidth','嘴宽',points.pt_mouth_corner_l,points.pt_mouth_corner_r],
    ['lipHeight','嘴唇高度',points.pt_lip_upper_outer_m,points.pt_lip_lower_outer_m],
    ['philtrum','人中长度',17148,points.pt_lip_upper_outer_m],
    ['chinHeight','下巴高度',2879,16958]
  ]
  return m=>{
    const p=m.positions
    return gauges.map(([id,label,a,b])=>{
      const u=a*3,v=b*3
      const value=1000*Math.hypot(p[u]-p[v],p[u+1]-p[v+1],p[u+2]-p[v+2])
      return {id,label,a,b,value,unit:'mm'}
    })
  }
}
