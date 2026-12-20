import {addGarment,createWardrobe,normalizeWardrobe,packWardrobe} from '../clothing/wardrobe.js'
import {checkWardrobeSize} from '../clothing/wardrobe-size.js'
import {garmentSlot} from '../clothing/definitions.js'
import {materialFields} from '../clothing/shader-settings.js'
import {readZmod} from '../clothing/wardrobe-zmod.js'
import {applyZfab} from '../clothing/wardrobe-zfab.js'
import {CommandError} from './errors.js'
import {maxBytes} from './garment-import-protocol.js'
import {versionOf} from './outfit.js'
import {checkPattern} from './pattern.js'

// One partial upload per editor grant. Only the final chunk can change the
// project. Keep byte buffers outside the undo history and never read paths.
const transfers=new WeakMap()
export function discardUpload(transfer){transfers.delete(transfer)}
export function collect(transfer,{s,origin},{version,format,id,region,chunk},mapKey){
  const {offset,data,final}=chunk
  const key=JSON.stringify([version,format,id,region,mapKey])
  const upload=offset?transfers.get(transfer):{key,s,origin,parts:[],offset:0}
  transfers.delete(transfer)
  if(upload?.key!==key||upload.s!==s||upload.origin!==origin||upload.offset!==offset)
    throw new CommandError('服装上传已更改或被中断。请从偏移 0 重新开始。')
  upload.offset+=data.length
  if(mapKey&&upload.offset>1_500_000)throw new CommandError('请使用不超过 150 万编码字符的贴图。')
  if(upload.offset>Math.ceil(maxBytes/3)*4||upload.parts.length>=8192)
    throw new CommandError('请使用不超过 32 MB 且不超过 8192 个分块的服装文件。')
  if(!final&&data.endsWith('='))throw new CommandError('只有最终分块可以包含 base64 填充。')
  upload.parts.push(data)
  if(!final){
    transfers.set(transfer,upload)
    return {version,nextOffset:upload.offset}
  }
  if(upload.offset%4)throw new CommandError('服装上传不完整。请提供完整的 base64 文件。')
  const encoded=upload.parts.join(''),binary=atob(encoded)
  if(mapKey)return {binary,encoded}
  if(binary.length>maxBytes)throw new CommandError('请选择不超过 32 MB 的服装文件。')
  return byteArray(binary)
}

function byteArray(binary){
  const bytes=new Uint8Array(binary.length)
  for(let i=0;i<bytes.length;i++)bytes[i]=binary.charCodeAt(i)
  return bytes
}

export async function decodeMap(raw,header){
  const mime=raw.startsWith('\x89PNG\r\n\x1a\n')?'png':raw.startsWith('\xff\xd8\xff')?'jpeg':
    raw.startsWith('RIFF')&&raw.slice(8,12)==='WEBP'?'webp':null
  if(!mime||header!==undefined&&header!=='data:image/'+mime+';base64')throw new CommandError('无效的服装图像格式。')
  const buffer=byteArray(raw)
  const bitmap=await createImageBitmap(new Blob([buffer],{type:'image/'+mime})).catch(()=>null)
  if(!bitmap)throw new CommandError('无法解码服装贴图。')
  const {width,height}=bitmap
  bitmap.close()
  return {width,height,mime}
}

async function readGarment(bytes,signal){
  const data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))
  if(!Array.isArray(data?.items)||data.items.length!==1)
    throw new CommandError('请上传一个仅包含一个项目的已保存 .garment.json。')
  if(data.maps?.length>64)throw new CommandError('最多使用 64 个不同的服装贴图。')
  const wardrobe=normalizeWardrobe(data)
  const item=wardrobe.items[0]
  for(const [region,{material}] of Object.entries(item.regions)){
    const original=data.items[0].regions?.[region]?.material
    for(const {type,key} of materialFields(material.shader,material.knitVersion)){
      if(type==='texture'&&original?.[key]&&!material[key])
        throw new CommandError('请使用嵌入的 PNG、JPEG 或 WebP 服装贴图。无法导入路径和外部图像。')
    }
  }
  // The native importer resolves map references and filters material fields.
  // Check the remaining embedded raster data before the renderer sees it.
  const {maps=[]}=packWardrobe(wardrobe)
  if(maps.length>64)throw new CommandError('最多使用 64 个不同的服装贴图。')
  let pixels=0
  for(const map of maps){
    signal.throwIfAborted()
    const [header,payload]=map.split(',')
    const raw=atob(payload)
    const {width,height}=await decodeMap(raw,header)
    pixels+=width*height
    if(Math.max(width,height)>4096||pixels>32e6)
      throw new CommandError('服装贴图每边最大 4096 px，总计最多 3200 万像素。')
  }
  return item
}

export function ready(ctx,version){
  if(ctx.s.engine!=='epic')throw new CommandError('请选择 MetaHuman 角色以编辑穿搭。')
  if(versionOf(ctx)!==version)throw new CommandError('穿搭已更改。请重新读取 humanoit_list_outfit。')
  if(ctx.motion?.active||ctx.motion?.dynamic||ctx.motion?.baking||ctx.clothing?.pattern)
    throw new CommandError('编辑穿搭前请停止运动并退出 Pattern。')
}

// Stage on a detached layer, retaining all other wardrobe items. Validate the
// entire texture table before a single undoable edit, as for a manual import.
async function prepare(s,bytes,{format,id,region='whole'},signal){
  const wardrobe=s.wardrobe?{...s.wardrobe,items:[...s.wardrobe.items]}:createWardrobe()
  const {items}=wardrobe
  if(format==='zfab'){
    const index=items.findIndex(item=>item.id===id)
    const target=items[index]
    if(!target?.pattern||!Object.hasOwn(target.regions,region))
      throw new CommandError('请从 humanoit_list_outfit 中选择缝合图层和区域。')
    const copy=items[index]=structuredClone(target)
    applyZfab(copy,region,bytes)
    return {wardrobe,receipt:{id,region}}
  }
  if(items.length>=32)throw new CommandError('穿搭已有 32 个图层。')
  const receipt={}
  const item=format==='zmod'?readZmod(bytes,({omittedJoins,skippedParts})=>{
    Object.assign(receipt,{omittedJoins,skippedParts})
  }):await readGarment(bytes,signal)
  checkPattern(item)
  // addGarment can hide previous footwear. Detach those layer headers
  // first so a rejected import cannot change their visibility.
  if(garmentSlot(item.type)==='feet'){
    for(const [i,other] of items.entries())
      if(garmentSlot(other.type)==='feet')items[i]={...other,visible:false}
  }
  const added=addGarment(wardrobe,item.type,{...item,id:crypto.randomUUID(),visible:true})
  return {wardrobe,receipt:{...receipt,added:added.id},added}
}

export async function run(ctx,name,args,{signal,guard,transfer=ctx}){
  const {s,origin}=ctx
  try{
    ready(ctx,args.version)
    const bytes=collect(transfer,ctx,args)
    if(!(bytes instanceof Uint8Array))return bytes
    const {wardrobe,added,receipt}=await prepare(s,bytes,args,signal)
    guard()
    if(ctx.s!==s||ctx.origin!==origin)throw new CommandError('服装导入期间项目已更改。')
    ready(ctx,args.version)
    try{checkWardrobeSize(wardrobe)}
    catch{throw new CommandError('请减少服装贴图或图层以符合衣橱预算。')}
    ctx.edit(state=>{
      state.wardrobe=wardrobe
      if(!added)return
      state.look.clothing=true
      state.look.shade='studio'
      if(added.type==='stocking')state.look.stockings=0
      if(['skirt','dress'].includes(added.type))state.look.skirt=false
      if(ctx.tab==='Clothing')ctx.clothing.showOutfit()
    },'commit',{panel:true})
    if(ctx.s!==s||s.wardrobe!==wardrobe)throw new CommandError('编辑器拒绝了此服装导入。')
    return {version:versionOf(ctx),...receipt}
  }catch(error){
    transfers.delete(transfer)
    signal.throwIfAborted()
    if(error instanceof CommandError)throw error
    throw new CommandError('无效或不支持的 .'+args.format+' 文件。请检查数据并从偏移 0 重新上传。')
  }
}
