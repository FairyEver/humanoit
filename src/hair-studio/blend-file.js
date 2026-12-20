import {unzipSync} from 'fflate'
import {readStyle} from './bake.js'
import {encodeAsset} from './import.js'
import {includeHairNotice} from './export-terms.js'

export function checkpoint(bytes){
  const {asset,...recipe}=readStyle(bytes)
  if(!recipe.groom.strandOnly||!asset||recipe.clip)throw Error('应为可编辑的纯发丝 .hair 文件。')
  const seen=new Set()
  const files=unzipSync(new Uint8Array(bytes),{filter:entry=>{
    const key=entry.name
    if(seen.has(key)||!['style.json','wig.bin','TERMS.txt'].includes(key))
      throw Error('归档中包含意外或重复的条目，请导出可编辑的样式。')
    seen.add(key)
    if(key!=='TERMS.txt')return false
    if(entry.originalSize>1e6)throw Error('说明文件过大。')
    return true
  }})
  return {recipe,asset,files}
}

function equal(a,b){
  if(a===b)return true
  if(!a||!b||a.length!==b.length)return false
  for(let i=0;i<a.length;i++)if(a[i]!==b[i])return false
  return true
}

export function checkPair(base,other){
  if(!equal(base.asset,other.asset))throw Error('请选择同一发丝资产的两个保存。')
  if(!equal(base.files['TERMS.txt'],other.files['TERMS.txt']))throw Error('发型的说明文件不一致。')
}

export function readBlendSource(bytes,asset,assetId,groom){
  const other=checkpoint(bytes),files={}
  includeHairNotice(files,groom,asset,assetId)
  checkPair({asset:new Uint8Array(encodeAsset(asset)),files},other)
  return other.recipe.groom
}
