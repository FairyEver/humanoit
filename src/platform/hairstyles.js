import {problem} from './project-file.js'

// Personal styles belong to the user's workspace. Both adapters expose the
// same flat, read-only collection without mounting the Projects directory.
export const hairstylesFolder='Hairstyles'
const extension=/\.hair$/i
export const hairstylePreview=file=>file.replace(extension,'.jpg')
export const validHairstyle=file=>typeof file==='string'&&extension.test(file)&&
  !file.startsWith('.')&&file.trim()===file&&!/[\x00-\x1f\x7f<>:"/\\|?*]/.test(file)&&
  !/^(con|prn|aux|nul|com\d|lpt\d)\./i.test(file)&&new TextEncoder().encode(file).length<=255

export const hairstyleLimit=preview=>preview?512000:130e6
export const hairstyleChanged=()=>problem(409,'该发型已变更。请重新打开发型库以加载最新版本。')

// List metadata only. Opening the library must not read hundreds of MB of
// geometry. A missing preview never hides an otherwise usable style.
export async function hairstyleRows(names,inspect,folderId){
  const rows=[]
  for await(const file of names){
    if(!validHairstyle(file))continue
    const style=await inspect(file)
    if(!style?.size||style.size>hairstyleLimit(false))continue
    const jpg=await inspect(hairstylePreview(file))
    const hasThumbnail=!!jpg?.size&&jpg.size<=hairstyleLimit(true)
    rows.push({file,name:file.replace(extension,''),...style,hasThumbnail,...(folderId?{folderId}:{})})
  }
  return rows.sort((a,b)=>b.updated-a.updated||a.file.localeCompare(b.file))
}

export function checkHairstyle(style,version){
  if(!style)throw problem(404,'未找到发型。')
  if(style.size>hairstyleLimit(false))throw problem(413,'请选择小于 130 MB 的发型。')
  if(!version||version!==style.version)throw hairstyleChanged()
}

// Full archive, recipe and wig validation belongs to the regular .hair
// importer. Reject obvious file swaps before passing bytes to any decoder.
export function hairstyleBytes(bytes,preview){
  if(bytes.byteLength>hairstyleLimit(preview))throw problem(413,'发型文件过大。')
  if(preview){
    if(bytes[0]!==255||bytes[1]!==216)throw problem(400,'无效的发型缩略图。')
  }else if(bytes[0]!==80||bytes[1]!==75||bytes[2]!==3||bytes[3]!==4)throw problem(400,'无效的 .hair 归档文件。')
  return bytes
}
