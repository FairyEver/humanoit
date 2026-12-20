import {contentItems,libraryItems} from '../../services/content-catalog.mjs'
import files from '../../services/pack-files.json' with {type:'json'}
import {libraryStatus,requestContentFile} from '../platform/content.js'
import {nativePack,packageStatus} from '../platform/packages.js'
import {web} from '../platform/host.js'
import {digest} from '../platform/web/projects.js'

export const facePackages=libraryItems.filter(item=>item.kind==='face')
export const localFacePackages=contentItems.filter(item=>item.kind==='face'&&!item.distributable)
export const hairPackages=libraryItems.filter(item=>item.kind==='hairstyle')

export async function installed(item,signal){
  if(web&&!nativePack()){
    const data=await packageStatus(signal)
    return data?.groups?.[item.id]?.missing.length===0
  }
  return await libraryStatus(item,signal)==='installed'
}

// Older Companions can serve a newly published revision by manifest and
// index. Pin the response in the browser before handing it to either decoder.
export async function verifiedFile(key,bytes){
  const record=files[key]
  if(!record||record.bytes!==bytes.byteLength||record.sha256!==await digest(bytes))
    throw Error('资源库文件校验失败。请在 设置 → 集成 → 扩展包 中检查。')
  return bytes
}

export async function readLibraryFile(key,signal){
  const response=web&&!nativePack()?
    await fetch((import.meta.env.BASE_URL||'./')+key.slice('Addons/'.length),{mode:'same-origin',redirect:'error',cache:'no-store',signal}):
    await requestContentFile(key,signal)
  if(!response.ok)throw Error('资源库文件不可用。请在 设置 → 集成 → 扩展包 中检查。')
  return verifiedFile(key,await response.arrayBuffer())
}

export function faceRecipe(item,bytes){
  const data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))
  if(data?.format!=='humanoit-face-1'||data.id!==item.id||data.version!==item.version||data.head?.preset!=='neutral')
    throw Error('面部预设与其扩展包不匹配。')
  const recipe={head:data.head,look:data.look,lighting:data.lighting}
  // A local portrait travels only in the verified file. Never fetch a URL
  // supplied by a recipe or add the portrait to the web assets.
  if(item.distributable===false){
    if(typeof data.thumb!=='string'||data.thumb.length>128000||!/^data:image\/jpeg;base64,[a-zA-Z0-9+/]+=*$/.test(data.thumb))
      throw Error('无效的本地面部肖像。')
    recipe.thumb=data.thumb
  }
  return recipe
}
