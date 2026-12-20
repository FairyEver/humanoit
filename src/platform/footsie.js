import {footsieKeys,expectedHash} from '../../services/package-catalog.mjs'
import files from '../../services/pack-files.json' with {type:'json'}
import {packFetch,hasPackageFile} from './pack-reader.js'

const inputs=new Map(footsieKeys.map(key=>[key.split('/').at(-1),key]))
const local={mode:'same-origin',credentials:'same-origin',redirect:'error',cache:'no-store'}
const node=typeof window==='undefined'&&globalThis.process?.versions?.node
const unavailable='请打开 设置 → 集成 → 扩展包 以配置 Footsie 2。'

// Like the DNA reader, use the verified package store in offline tools and
// the private route in the editor, including dedicated preview workers.
export async function footsieBytes(name,{signal}={}){
  const key=inputs.get(name)
  if(!key)throw Error('未知的 Footsie 2 输入。')
  signal?.throwIfAborted()
  try{
    if(node){
      const path='../../services/package-store.mjs'
      const {readMountedFile}=await import(/* @vite-ignore */ path)
      const data=await readMountedFile(key)
      signal?.throwIfAborted()
      return new Uint8Array(data).buffer
    }
    if(hasPackageFile(key)){
      const response=await packFetch(key.slice('Addons'.length),{...local,signal})
      if(response.ok){
        const data=await response.arrayBuffer()
        if(expectedHash(files[key],data.byteLength))return data
      }
    }
  }catch(cause){
    signal?.throwIfAborted()
    throw Error(unavailable,{cause})
  }
  throw Error(unavailable)
}

export async function footsieJSON(name,options){
  if(typeof name!=='string'||!name.endsWith('.json'))throw Error('需要 Footsie 2 元数据。')
  return JSON.parse(new TextDecoder().decode(await footsieBytes(name,options)))
}

// A small verified marker for the optional motion. Defer expensive fitted
// geometry and image reads to the feature that actually needs each file.
export async function hasFootsie(){
  try{
    await footsieBytes('take01-loop.json')
    return true
  }catch{return false}
}

const types={u1:Uint8Array,u2:Uint16Array,u4:Uint32Array,f4:Float32Array}
export async function footsieData(name){
  const [spec,bin]=await Promise.all([footsieJSON(name+'.json'),footsieBytes(name+'.bin')])
  if(spec.length!==bin.byteLength)throw Error('Footsie 2 扩展包不完整。')
  function decode(v){
    if(Array.isArray(v)&&v.length===3&&Object.hasOwn(types,v[0]))return new types[v[0]](bin,v[1],v[2])
    if(v&&typeof v==='object')for(const k of Object.keys(v))v[k]=decode(v[k])
    return v
  }
  return decode(spec)
}
