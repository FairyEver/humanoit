// Three scalar channels in template space. The first is local pigment absorption,
// the second is red chroma variation centered on 128. The third modulates
// local roughness without writing any highlights into the pigment.
export const mapSize=384
const bytes=mapSize*mapSize*3
export function packFaceMap(data){
  if(data.length!==bytes)throw Error('面部贴图尺寸错误')
  let s=''
  for(let i=0;i<bytes;i+=8192)s+=String.fromCharCode(...data.subarray(i,i+8192))
  return btoa(s)
}
export function unpackFaceMap(value){
  if(typeof value!=='string'||value.length!==4*Math.ceil(bytes/3))throw Error('无效的面部贴图')
  const s=atob(value)
  if(s.length!==bytes)throw Error('面部贴图长度无效')
  const data=new Uint8Array(bytes)
  for(let i=0;i<bytes;i++)data[i]=s.charCodeAt(i)
  return data
}
