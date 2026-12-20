// Character archives use little-endian numbers.
// Matrix data is Eigen column-major. File-facing functions accept only
// the pinned template dimensions, never an allocation requested by a file.
export const bodyMagic=0x8c3b5f5e,faceMagic=0x8c3b5f6e
export const vertices=54412,bones=342,model='0.5.0',faceModel='xB32EJPg'
export const lodCounts=[54412,13575,4597,1239]
export const faceCounts=[[38,1817],[54,1915],[53,1915],[50,1200],[41,1934],[54,2098],[53,2098],[45,3360],[44,3360],[56,2123],[56,2123],[82,2529],[82,2529],[69,4961],[40,879],[40,879],[75,11300],[46,1315],[52,1741],[64,3191],[52,1225],[52,1225]]
const strings=new TextDecoder('utf-8',{fatal:true}),encoder=new TextEncoder()
const check=(ok,label='数据')=>{if(!ok)throw Error('不支持的或已损坏的 Creator 状态 · '+label)}
const view=data=>new Uint8Array(data.buffer??data,data.byteOffset||0,data.byteLength)
const little=new Uint8Array(new Uint16Array([1]).buffer)[0]===1
export function stateType(input){
  const a=view(input)
  if(a.length<8)return null
  const tag=new DataView(a.buffer,a.byteOffset,a.length).getUint32(0,true)
  return tag===bodyMagic?'body':tag===faceMagic?'face':null
}
class Reader{
  pos=0
  constructor(bytes){
    this.a=view(bytes);this.v=new DataView(this.a.buffer,this.a.byteOffset,this.a.length)
    check(this.a.length<=6e6&&little,'缓冲区长度')
  }
  at(n){
    const p=this.pos
    check(p+n<=this.a.length,'文件被截断')
    this.pos+=n
    return p
  }
  u(){return this.v.getUint32(this.at(4),true)}
  byte(){return this.v.getUint8(this.at(1))}
  flag(){const v=this.byte();check(v<=1,'布尔值');return !!v}
  f(limit=1000){const v=this.v.getFloat32(this.at(4),true);check(Math.abs(v)<=limit,'数值范围');return v}
  string(){
    const n=this.u();check(n>0&&n<=256,'字符串')
    const p=this.at(n)
    return strings.decode(this.a.subarray(p,p+n))
  }
  vec(n,limit=1000){
    const p=this.at(4*n)
    const out=new Float32Array(n)
    new Uint8Array(out.buffer).set(this.a.subarray(p,p+n*4))
    check(out.every(x=>Math.abs(x)<=limit),'向量范围')
    return out
  }
  matrix(rows,cols,optional=false,limit=1000){
    const h=this.u(),w=this.u()
    check(h===rows&&(w===cols||optional&&!w),'矩阵 '+h+' × '+w)
    return this.vec(h*w,limit)
  }
  array(max,limit){
    const n=this.u()
    check(n<=max,'索引数量')
    const a=Array.from({length:n},()=>this.u())
    check(a.every(i=>i<limit),'索引范围')
    return a
  }
  done(){check(this.pos===this.a.length,'意外的尾部数据 (trailing data)')}
}
class Writer{
  data=new Uint8Array(3200000)
  dv=new DataView(this.data.buffer)
  pos=0
  u(n){this.dv.setUint32(this.pos,n,true);this.pos+=4}
  byte(n){this.dv.setUint8(this.pos,+n);this.pos++}
  f(v){this.dv.setFloat32(this.pos,v,true);this.pos+=4}
  raw(bytes){this.data.set(bytes,this.pos);this.pos+=bytes.length}
  string(s){const a=encoder.encode(s);this.u(a.length);this.raw(a)}
  matrix(a,rows){
    this.u(rows);this.u(a.length/rows)
    this.floats(a)
  }
  floats(a){this.raw(view(a instanceof Float32Array?a:Float32Array.from(a)))}
  array(a){this.u(a.length);for(const k of a)this.u(k)}
  output(){return this.data.slice(0,this.pos)}
}
// The body identity appends the body type after the shape data.
export function readBodyState(data){
  const r=new Reader(data)
  check(r.u()===bodyMagic,'身体文件头')
  const version=r.u()
  check(version===14||version===15,'身体版本')
  check(r.string()===model,'身体模型')
  const gui=r.matrix(580,1,false,499)
  const count=r.u()
  check(r.u()===0&&count<=30,'目标')
  const targets=[],names=new Set()
  for(let i=0;i<count;i++){
    const name=r.string(),v=r.f()
    check(/^[\w /()'-]{1,96}$/.test(name)&&!names.has(name),'测量名称')
    names.add(name);targets.push([name,v])
  }
  const v=r.matrix(3,vertices),j=r.matrix(3,bones),seam=r.matrix(3,vertices,true)
  const positions=r.matrix(3,vertices),joints=r.matrix(3,bones),axes=r.matrix(3,3*bones,false,3)
  const delta=r.f(10),floor=r.flag(),locks=r.array(580,580)
  const faceBlend=r.f(10),faceState=r.flag()?r.matrix(1397,1):null,scale=r.f(10)
  const evaluatePose=version===15?r.flag():false
  const type=r.byte()
  check(delta>=0&&scale>.05&&type<=18,'身体属性')
  r.done()
  return {version,gui,targets,v,j,seam,positions,joints,axes,delta,floor,locks,faceBlend,faceState,scale,evaluatePose,type}
}
export function writeBodyState(s){
  const w=new Writer()
  w.u(bodyMagic);w.u(s.version);w.string(model)
  w.matrix(s.gui,580)
  // TargetMeasurements.size() is a 64-bit size_t in the desktop archive.
  w.u(s.targets.length);w.u(0)
  for(const [name,value] of s.targets){w.string(name);w.f(value)}
  for(const a of [s.v,s.j,s.seam,s.positions,s.joints,s.axes])w.matrix(a,3)
  w.f(s.delta);w.byte(s.floor);w.array(s.locks)
  w.f(s.faceBlend);w.byte(!!s.faceState)
  if(s.faceState)w.matrix(s.faceState,1397)
  w.f(s.scale)
  if(s.version===15)w.byte(s.evaluatePose)
  w.byte(s.type)
  const bytes=w.output()
  readBodyState(bytes)
  return bytes
}
// The mesh wrapper appends orientation, normals and LOD counts.
export function readFaceState(data){
  const r=new Reader(data)
  check(r.u()===faceMagic,'面部文件头')
  const version=r.u()
  check(version===2||version===3,'面部版本')
  check(r.string()===faceModel&&r.u()===faceCounts.length,'面部模型')
  const patches=faceCounts.map(([modes,n])=>{
    const scale=r.f(50),center=r.matrix(3,1),quaternion=r.matrix(4,1,false,2)
    check(scale>.01&&Math.abs(Math.hypot(...quaternion)-1)<.001,'补丁变换')
    const weights=r.matrix(modes,1),offsets=r.matrix(3,n,true)
    return {scale,center,quaternion,weights,offsets}
  })
  const points=r.matrix(3,30705),markers=r.array(24049,24049)
  check(markers.length===new Set(markers).size,'重复标记')
  const factor=r.f(10),symmetry=r.flag(),evaluateBody=version===3?r.flag():true
  const orientation=r.byte(),count=r.u()
  check(orientation<2&&(count===73823||count===0),'身体法线数量')
  const normals=r.vec(count*3,2),lods=r.array(4,60000)
  check(!count&&!lods.length||lods.length===4&&lods.every((n,i)=>n===lodCounts[i])&&count>0,'面部 LOD')
  r.done()
  return {version,patches,points,markers,factor,symmetry,evaluateBody,orientation,normals,lods}
}
export function writeFaceState(s){
  const w=new Writer()
  w.u(faceMagic);w.u(s.version);w.string(faceModel);w.u(s.patches.length)
  for(const p of s.patches){
    w.f(p.scale);w.matrix(p.center,3);w.matrix(p.quaternion,4)
    w.matrix(p.weights,p.weights.length);w.matrix(p.offsets,3)
  }
  w.matrix(s.points,3);w.array(s.markers)
  w.f(s.factor);w.byte(s.symmetry)
  if(s.version===3)w.byte(s.evaluateBody)
  w.byte(s.orientation);w.u(s.normals.length/3);w.floats(s.normals);w.array(s.lods)
  const bytes=w.output()
  readFaceState(bytes)
  return bytes
}
