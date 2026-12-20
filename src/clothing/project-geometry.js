import {Quaternion,Vector3} from 'three'
import {readShoe,shoeParts} from './shoe-sections.js'

// Local geometry is inert project data. It never names a file, shader,
// external buffer or script. Author one shoe and fit each side separately.
const anchors=new Set(['head','neck_01','spine_03','pelvis','hand_l','hand_r','foot_l','foot_r'])
const record=x=>x&&typeof x==='object'&&!Array.isArray(x)
const validRegion=key=>typeof key==='string'&&/^[A-Za-z][\w-]{0,39}$/.test(key)&&
  !(key in Object.prototype)&&key!=='whole'&&key!=='prototype'
function numbers(values,n,bound){
  if(!Array.isArray(values)||values.length!==n)throw Error('项目网格坐标数量不正确。')
  for(const value of values)if(!Number.isFinite(value)||Math.abs(value)>bound)throw Error('项目网格坐标无效。')
  return values.slice()
}

function readPart(part){
  if(!record(part)||!validRegion(part.region))throw Error('请为每个网格部件提供有效的区域名称。')
  const {region,indices}=part,n=part.positions?.length/3
  if(!Number.isInteger(n)||n<3||!Array.isArray(indices)||indices.length<3||indices.length%3)
    throw Error('请使用 XYZ 顶点三元组和三角形索引三元组。')
  const positions=numbers(part.positions,n*3,2000)
  const uv=part.uv===undefined?null:numbers(part.uv,2*n,1e5)
  const used=new Set()
  for(const id of indices){
    if(!Number.isInteger(id)||id<0||id>=n)throw Error('项目网格索引超出了所属部件的范围。')
    used.add(id)
  }
  if(used.size!==n)throw Error('请从项目网格中移除未使用的顶点。')
  const a=new Vector3(),b=new Vector3(),c=new Vector3()
  for(let i=0;i<indices.length;i+=3){
    a.fromArray(positions,indices[i]*3)
    b.fromArray(positions,indices[i+1]*3).sub(a)
    c.fromArray(positions,indices[i+2]*3).sub(a)
    if(b.cross(c).lengthSq()<1e-12)throw Error('请移除项目网格中的退化三角形。')
  }
  return {region,positions,indices:indices.slice(),...(uv&&{uv})}
}

const generated=new WeakMap()
function meshParts({shoe,parts}){
  if(!shoe)return parts
  let built=generated.get(shoe)
  if(!built)generated.set(shoe,built=shoeParts(shoe))
  return built.concat(parts)
}

export function readProjectGeometry(type,input){
  if(!record(input)||input.version!==1)throw Error('请使用版本 1 的项目几何体。')
  const shoes=type==='projectShoes'
  if(!shoes&&!anchors.has(input.anchor))throw Error('请选择受支持的物体关节。')
  if(!shoes&&(input.shoe!==undefined||input.closed!==undefined)||shoes&&input.anchor!==undefined)
    throw Error('请二选一：成对鞋履或单个绑定关节的物体。')
  if(input.closed!==undefined&&typeof input.closed!=='boolean')throw Error('闭合鞋履请使用布尔值。')
  const raw=input.parts===undefined?[]:input.parts
  if(!Array.isArray(raw)||raw.length>24)throw Error('项目网格部件最多 24 个。')
  const geometry={version:1,parts:[]}
  if(shoes){
    geometry.closed=input.closed===true
    if(input.shoe!==undefined){
      if(!record(input.shoe))throw Error('鞋履截面无效。')
      geometry.shoe=readShoe(input.shoe)
    }
  }else geometry.anchor=input.anchor
  const pieces=meshParts(geometry).concat(raw)
  if(!pieces.length)throw Error('请提供项目网格部件或鞋履截面。')
  let vertices=0,triangles=0
  for(const part of pieces){
    if(!Array.isArray(part?.positions)||!Array.isArray(part.indices))throw Error('请为每个部件提供顶点位置和索引。')
    vertices+=part.positions.length/3
    triangles+=part.indices.length/3
    if(vertices>40000||triangles>80000)throw Error('镜像前项目网格请限制在 40,000 个顶点和 80,000 个三角形以内。')
  }
  geometry.parts=raw.map(readPart)
  return geometry
}

export function meshRegions({shoe,parts}){
  const names=new Set(shoe?['upper','lining','sole']:[])
  if(shoe?.heel)names.add('heel')
  for(const {region} of parts)names.add(region)
  return names
}

function joint(body,name){
  const id=body.jointNames.indexOf(name)
  if(id<0)throw Error('此人体模型缺少 '+name+' 关节。')
  return id
}

function shoeFit(body,frame,sign,{ease,scale,length}){
  const point=key=>new Vector3().fromArray(frame.joints,3*joint(body,key+(sign===1?'_l':'_r')))
  const ankle=point('foot'),forward=point('ball').sub(ankle)
  forward.y=0
  if(forward.length()<.001)throw Error('足部没有可用的朝向。')
  forward.normalize()
  const outside=new Vector3(forward.z,0,-forward.x).multiplyScalar(sign)
  const bodyScale=(frame.stature||169)/169
  let floor=ankle.y,toe=0,heel=0,left=0,right=0
  const p=new Vector3()
  for(let i=0;i<frame.positions.length;i+=3){
    p.fromArray(frame.positions,i)
    if(p.x*sign<=0||p.y>ankle.y+.015*bodyScale)continue
    floor=Math.min(floor,p.y)
    p.sub(ankle)
    const x=p.dot(outside),z=p.dot(forward)
    left=Math.min(left,x);right=Math.max(right,x)
    toe=Math.max(toe,z);heel=Math.max(heel,-z)
  }
  const mm=scale/100000
  const width=Math.max(.5*bodyScale,(right-left)/.091)*mm*(1+ease*.01)
  const height=Math.max(.5*bodyScale,(ankle.y-floor)/.077)*mm
  const front=Math.max(.5*bodyScale,toe/.176)*mm*length*.01
  const rear=Math.max(.5*bodyScale,heel/.045)*mm*length*.01
  return (out,x,y,z)=>out.set(ankle.x,floor+y*height,ankle.z)
    .addScaledVector(forward,z*(z<0?rear:front)).addScaledVector(outside,x*width)
}

function objectFit(body,frame,anchor,{turn,scale}){
  const centre=new Vector3().fromArray(frame.joints,3*joint(body,anchor))
  const angle=turn*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle)
  const mm=scale/100000*(frame.stature||169)/169
  return (out,x,y,z)=>out.set(c*x+s*z,y,c*z-s*x).multiplyScalar(mm).add(centre)
}

export function cutProjectGeometry(builder,body,frame,item){
  const {geometry,regions:{whole:{fit}}}=item
  const shoes=item.type==='projectShoes',p=new Vector3()
  const parts=meshParts(geometry)
  for(const sign of shoes?[1,-1]:[1]){
    const fitPoint=shoes?shoeFit(body,frame,sign,fit):objectFit(body,frame,geometry.anchor,fit)
    for(const {positions,uv,indices,region} of parts){
      const offset=builder.regions.length
      for(let i=0;i<positions.length/3;i++){
        const x=positions[3*i],y=positions[3*i+1],z=positions[3*i+2]
        fitPoint(p,x,y,z)
        builder.vertex(region,p,(uv?.[2*i]??x)*.001,(uv?.[2*i+1]??y)*.001)
      }
      for(let i=0;i<indices.length;i+=3){
        const a=offset+indices[i],b=offset+indices[i+1],c=offset+indices[i+2]
        if(sign>0)builder.tri(a,b,c)
        else builder.tri(a,c,b)
      }
    }
  }
}

// Keep the sole, hardware and heel in the same joint frame even if the
// closest triangles on the body would give them different skin weights.
export function poseProjectGeometry(cut,ref,frame,body,positions,item){
  const names=item.type==='projectShoes'?['foot_l','foot_r']:[item.geometry.anchor]
  const n=positions.length/names.length,p=new Vector3()
  for(const [side,name] of names.entries()){
    const id=joint(body,name)
    const rotation=new Quaternion().fromArray(frame.rotations,id*4)
      .multiply(new Quaternion().fromArray(ref.rotations,id*4).invert())
    const start=new Vector3().fromArray(ref.joints,id*3)
    const end=new Vector3().fromArray(frame.joints,id*3)
    for(let i=side*n;i<(side+1)*n;i+=3){
      p.fromArray(cut.positions,i).sub(start).applyQuaternion(rotation).add(end).toArray(positions,i)
    }
  }
}
