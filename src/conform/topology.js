import {epicExportNotice} from '../epic/export-terms.js'
import {assembly} from '../dna/archive.js'
import {faceLayout} from '../dna/face.js'
import {Reader} from '../dna/format.js'
import {zipSync,strToU8} from 'fflate'

export const slots={combined:'全身角色',body:'身体',head:'头部',teeth:'牙齿',eyeLeft:'左眼',eyeRight:'右眼'}
const cache=new Map()
function indexList(r,count){
  const len=r.u32()
  if(count!==undefined&&len!==count)throw Error('模板布局尺寸不匹配')
  return Uint32Array.from({length:len},()=>r.u32())
}
async function topology(slot){
  let meta,ids
  if(slot==='combined'||slot==='body'){
    const a=await assembly(),k=slot+'0'
    ids=slot==='body'?a.bodyIndex0:null
    meta={name:slot+'_lod0_mesh',count:ids?.length||a.counts[0],layout:a[k+'Topology'],uv:a[k+'UV']}
  }else meta=await faceLayout(slot)
  const uvReader=new Reader(meta.uv),n=uvReader.u32()
  const uv=new Float32Array(n*2)
  for(let i=0;i<n;i++)uv[i*2]=uvReader.float()
  uvReader.expect(n)
  for(let i=0;i<n;i++)uv[2*i+1]=uvReader.float()
  uvReader.done()
  const reader=new Reader(meta.layout)
  const vertex=indexList(reader),tex=indexList(reader,vertex.length)
  indexList(reader,vertex.length)
  const faces=new Int32Array(4*reader.u32()).fill(-1)
  let triangleCount=0
  for(let i=0;i<faces.length;i+=4){
    const size=reader.u32()
    triangleCount+=size-2
    if(size!==3&&size!==4)throw Error('意外的模板多边形')
    for(let j=i;j<i+size;j++)faces[j]=reader.u32()
  }
  return {slot,count:meta.count,name:meta.name,ids,uv,vertex,tex,faces,triangleCount}
}
export function layout(slot){
  if(!Object.hasOwn(slots,slot))throw Error('请选择模板槽位')
  if(!cache.has(slot))cache.set(slot,topology(slot))
  return cache.get(slot)
}

export function templateOBJ(t,p){
  if(p.length!==3*t.count)throw Error('模板几何体的顶点数量已变化')
  const lines=['# Humanoit · Creator 模板，中性空间，Y 轴向上，厘米','# 请保留点顺序或 UV 对应关系。','o '+t.name]
  for(let i=0;i<p.length;i+=3)lines.push('v '+p[i]+' '+p[i+1]+' '+p[i+2])
  for(let i=0;i<t.uv.length;i+=2)lines.push('vt '+t.uv[i]+' '+t.uv[i+1])
  for(let i=0;i<t.faces.length;i+=4){
    let s='f'
    for(let j=i;j<i+4;j++){
      const id=t.faces[j]
      if(id>=0)s+=' '+(t.vertex[id]+1)+'/'+(t.tex[id]+1)
    }
    lines.push(s)
  }
  return lines.join('\n')+'\n'
}
export async function templatePositions(slot,rest,neutral){
  if(slot==='combined')return Float32Array.from(rest,x=>x*100)
  if(slot==='body'){
    const {ids}=await layout('body')
    return Float32Array.from({length:ids.length*3},(_,i)=>rest[ids[(i/3)|0]*3+i%3]*100)
  }
  return neutral[slot].slice()
}
export async function templatePackage(rest,neutral){
  const files={}
  for(const slot of Object.keys(slots)){
    const t=await layout(slot)
    const p=await templatePositions(slot,rest,neutral)
    files[slot+'.obj']=strToU8(templateOBJ(t,p))
  }
  files['README.txt']=strToU8([
    'Humanoit · Creator 模板部件','',
    '这些无贴图的中性网格使用厘米单位，Y 轴向上。',
    'combined.obj 包含身体空间中的焊接身体和头部。',
    'body.obj 使用单独的身体顺序。四个面部部件使用面部绑定的中性坐标。',
    '在 DCC 中编辑中性形状时，请保持各部件原本的顶点顺序或 UV。',
    '应用变换时，请将四个面部部件保持在一起。',
    '选择“贴合网格”可重新打开单个 OBJ 文件。可使用完整网格或单独部件。',
    '如需可编辑的姿势和材质，请保留你的 .humanoit 项目。',
    ...epicExportNotice
  ].join('\n'))
  return zipSync(files,{level:3})
}
