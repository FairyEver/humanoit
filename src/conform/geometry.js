// Read geometry only. Materials, external resources, scripts and animation
// tracks in an artist's file are never needed for point correspondence.
import {Matrix4,Vector3,Quaternion} from 'three'
const maxPoints=800000,maxCorners=4800000
function valid(ok,text){if(!ok)throw Error(text)}
function check(mesh,pointLimit=maxPoints,cornerLimit=maxCorners){
  const {positions:p,uv,triangles:i,tex:t}=mesh
  valid(p.length>=9&&p.length<=pointLimit*3&&i.length>=3&&i.length<=cornerLimit,'请选择不超过 800,000 个点的三角化或多边形表面。')
  valid(p.every(x=>Number.isFinite(x)&&Math.abs(x)<1e7)&&uv.every(x=>Number.isFinite(x)&&Math.abs(x)<1e4),'网格坐标无效。')
  valid(i.every(x=>x>=0&&3*x<p.length)&&t.every(x=>x===-1||x>=0&&2*x<uv.length),'面索引超出范围。')
  return mesh
}
function index(str,n,allowEmpty=false){
  if(allowEmpty&&!str)return -1
  const i=Number(str)
  valid(Number.isInteger(i)&&i!==0&&Math.abs(i)<=n,'OBJ 索引无效')
  return i<0?n+i:i-1
}
export function readOBJ(input){
  const s=typeof input==='string'?input:new TextDecoder().decode(input)
  const p=[],uv=[],faces=[],tex=[]
  let name='',start=0,first=-1
  // Single-pass line scanner avoids allocating a second list of all strings.
  while(start<s.length){
    let end=s.indexOf('\n',start)
    if(end<0)end=s.length
    const line=s.slice(start,end).trim()
    start=end+1
    if(!line||line[0]==='#'||!['v','o','f'].includes(line[0]))continue
    const row=line.split('#',1)[0].trim().split(/\s+/)
    if(row[0]==='v'){
      valid(row.length>=4&&p.length<maxPoints*3,'OBJ 位置数组无效或过大。')
      p.push(+row[1],+row[2],+row[3])
    }else if(row[0]==='vt'){
      valid(row.length>=3&&uv.length<maxPoints*4,'OBJ 纹理数组无效或过大。')
      uv.push(+row[1],+row[2])
    }else if(row[0]==='o'){
      if(!name)name=row.slice(1).join(' ').slice(0,100)
      // Native Surface model exports put the body first and the outfit,
      // teeth and hair under different OBJ objects.
      if(first===0&&name==='Fitted body'&&faces.length)break
      if(first<0)first=p.length
    }else if(row[0]==='f'){
      valid(row.length>=4&&row.length<4096&&faces.length<maxCorners,'OBJ 多边形无效或过大。')
      let a,b,u,v
      for(let j=1;j<row.length;j++){
        const [pos,coord]=row[j].split('/')
        const id=index(pos,p.length/3),tx=index(coord,uv.length/2,true)
        if(j===1){a=id;u=tx}
        if(j>=3){faces.push(a,b,id);tex.push(u,v,tx)}
        b=id;v=tx
      }
    }
  }
  return check({format:'OBJ',name,positions:new Float32Array(p),uv:new Float32Array(uv),triangles:new Uint32Array(faces),tex:new Int32Array(tex)})
}
const lanes={SCALAR:1,VEC2:2,VEC3:3,VEC4:4}
const encoding={5120:['getInt8',1,127],5121:['getUint8',1,255],5122:['getInt16',2,32767],5123:['getUint16',2,65535],5125:['getUint32',4,4294967295],5126:['getFloat32',4,1]}
export function readGLB(bytes,{scan=false}={}){
  // Dense scan inputs are reduced in a temporary worker. Correspondence
  // imports still require the full template and retain the original limits.
  const pointLimit=scan?5000000:maxPoints,cornerLimit=scan?30000000:maxCorners
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  valid(v.byteLength>28&&v.getUint32(0,true)===0x46546c67&&v.getUint32(4,true)===2&&v.getUint32(8,true)===v.byteLength,'需要有效的 GLB 2.0 文件。')
  const jsonSize=v.getUint32(12,true)
  valid(jsonSize>0&&jsonSize<=16e6&&jsonSize+28<=bytes.length&&v.getUint32(16,true)===0x4e4f534a,'GLB 场景描述无效。')
  const raw=JSON.parse(new TextDecoder().decode(bytes.subarray(20,20+jsonSize)))
  const offset=jsonSize+28,length=v.getUint32(offset-8,true)
  valid(length+offset<=bytes.length&&v.getUint32(offset-4,true)===0x004e4942&&raw.buffers?.length===1&&!raw.buffers[0].uri,'请选择包含一个内嵌二进制缓冲区的 GLB。')
  function values(idx,components,kind){
    const a=raw.accessors?.[idx],view=raw.bufferViews?.[a?.bufferView]
    const spec=encoding[a?.componentType]
    valid(view&&view.buffer===0&&spec&&lanes[a.type]===components&&!a.sparse&&!view.extensions?.EXT_meshopt_compression,'请使用普通的未压缩 GLB 几何体。')
    const [method,size,range]=spec,n=a.count
    valid(Number.isInteger(n)&&n>0&&n<=(kind==='index'?cornerLimit:pointLimit),scan?'请使用最多 500 万顶点、1000 万三角形的扫描模型。':'GLB 点数无效。')
    const stride=view.byteStride??components*size,start=a.byteOffset??0,base=view.byteOffset??0
    const end=start+(n-1)*stride+size*components
    valid([stride,start,base,view.byteLength].every(x=>Number.isSafeInteger(x)&&x>=0)&&stride>=components*size&&end<=view.byteLength&&base+end<=length,'GLB 访问器被截断。')
    if(kind==='index')valid([5121,5123,5125].includes(a.componentType)&&!a.normalized,'GLB 三角形索引无效。')
    const result=kind==='index'?new Uint32Array(n):new Float32Array(n*components)
    for(let i=0,d=0;i<n;i++)for(let k=0;k<components;k++){
      const x=v[method](offset+base+start+i*stride+k*size,true)
      result[d++]=a.normalized?Math.max(-1,x/range):x
    }
    return result
  }
  const nodes=raw.nodes||[]
  valid(nodes.length>0&&nodes.length<64000,'场景节点数量无效。')
  const parent=new Int32Array(nodes.length).fill(-1)
  for(const [i,node] of nodes.entries())for(const j of node.children||[]){
    valid(Number.isInteger(j)&&j>=0&&j<nodes.length&&parent[j]<0,'GLB 层级无效。')
    parent[j]=i
  }
  const world=[]
  function matrix(i,depth=0){
    valid(depth<512&&nodes[i],'GLB 场景图无效。')
    if(world[i])return world[i]
    const node=nodes[i]
    const m=node.matrix?new Matrix4().fromArray(node.matrix):
      new Matrix4().compose(new Vector3().fromArray(node.translation||[0,0,0]),new Quaternion().fromArray(node.rotation||[0,0,0,1]),new Vector3().fromArray(node.scale||[1,1,1]))
    if(parent[i]>=0)m.premultiply(matrix(parent[i],depth+1))
    valid(m.elements.every(Number.isFinite),'GLB 变换无效。')
    return world[i]=m
  }
  const candidates=[]
  for(let i=0;i<nodes.length;i++){
    const node=nodes[i],m=raw.meshes?.[node.mesh]
    if(!m)continue
    for(const prim of m.primitives){
      if((prim.mode??4)!==4||prim.attributes?.POSITION===undefined)continue
      const count=raw.accessors?.[prim.attributes.POSITION]?.count
      const name=(node.name||m.name||'').slice(0,128)
      const main=/fitted[_ ]body|combined_lod0_mesh/i.test(name)
      candidates.push({name,i,prim,count,main})
    }
  }
  valid(candidates.length,'GLB 不包含三角形几何体。')
  const {name,i,prim}=candidates.sort((a,b)=>Number(b.main)-Number(a.main)||b.count-a.count)[0]
  const positions=values(prim.attributes.POSITION,3)
  const p=new Vector3(),m=matrix(i)
  // glTF is always in metres, with Y up. Internal fit coordinates use cm.
  for(let j=0;j<positions.length;j+=3)p.fromArray(positions,j).applyMatrix4(m).multiplyScalar(100).toArray(positions,j)
  const uv=!scan&&prim.attributes.TEXCOORD_0!=null?values(prim.attributes.TEXCOORD_0,2):new Float32Array(0)
  const triangles=prim.indices!=null?values(prim.indices,1,'index'):Uint32Array.from({length:positions.length/3},(_,i)=>i)
  valid(triangles.length%3===0,'GLB 中的三角形不完整。')
  const tex=scan?new Int32Array(0):uv.length?Int32Array.from(triangles):new Int32Array(triangles.length).fill(-1)
  const joints=new Map()
  const skin=raw.skins?.[nodes[i].skin]
  if(skin)for(const j of skin.joints){
    const id=nodes[j]?.name
    if(id&&typeof id==='string'){
      const pos=new Vector3(),q=new Quaternion(),scale=new Vector3()
      matrix(j).decompose(pos,q,scale)
      joints.set(id,{position:pos.toArray(),rotation:q.normalize().toArray()})
    }
  }
  return check({format:'GLB',name,positions,uv,triangles,tex,joints,primitiveCount:candidates.length},pointLimit,cornerLimit)
}
export async function readGeometry(file){
  valid(file.size<=160e6&&file.size>0,'请选择不超过 160 MB 的网格。')
  const bytes=new Uint8Array(await file.arrayBuffer())
  return bytes[0]===103&&bytes[1]===108?readGLB(bytes):readOBJ(bytes)
}
