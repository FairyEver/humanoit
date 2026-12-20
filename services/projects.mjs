import {createHash,randomUUID} from 'node:crypto'
import {constants} from 'node:fs'
import {link,lstat,mkdir,open,readdir,rename,unlink,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {humanoitPaths} from './humanoit-home.mjs'
import {unzipSync} from 'fflate'

import {validateGlb,validAsset,valid,validate,thumbnail,limit,extensions,problem,conflict} from '../src/platform/project-file.js'
import {hairstylesFolder,validHairstyle,hairstylePreview,hairstyleRows,hairstyleLimit,checkHairstyle,
  hairstyleBytes,hairstyleChanged} from '../src/platform/hairstyles.js'
const digest=bytes=>createHash('sha256').update(bytes).digest('hex')
// On Windows a path stat can report device 0 where the same open file
// reports its volume serial. A trip to the shelf must not age the book.
const version=s=>digest([process.platform==='win32'?0:s.dev,s.ino,s.size,s.mtimeNs,s.ctimeNs].join(':'))
const metadata=(file,s,hasThumbnail)=>({
  file,name:file.replace(extensions,''),updated:Number(s.mtimeMs),size:Number(s.size),version:version(s),hasThumbnail
})
async function inspect(dir,file,read=false){
  const handle=await open(join(dir,file),constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK)
  try{
    const s=await handle.stat({bigint:true})
    if(!s.isFile())throw problem(404,'未找到项目。')
    if(read&&s.size>limit)throw problem(413,'请选择小于 256 MB 的项目。')
    // The ZIP directory contains all member names. Inspect only the tail
    // for the file picker, without inflating every character in the folder.
    const size=Number(s.size)
    const bytes=read?await handle.readFile():Buffer.alloc(Math.min(size,65536))
    if(!read)await handle.read(bytes,0,bytes.length,size-bytes.length)
    if(read&&version(s)!==version(await handle.stat({bigint:true})))throw conflict()
    return {row:metadata(file,s,bytes.includes('thumbnail.jpg')),bytes}
  }finally{await handle.close()}
}

async function list(dir){
  const projects=[]
  for(const entry of await readdir(dir,{withFileTypes:true})){
    if(!entry.isFile()||!valid(entry.name))continue
    try{projects.push((await inspect(dir,entry.name)).row)}
    catch(e){if(!['ENOENT','ELOOP'].includes(e.code))throw e}
  }
  return projects.sort((a,b)=>b.updated-a.updated||a.file.localeCompare(b.file))
}

async function hairstyles(root,file,preview,expected){
  const dir=join(root,hairstylesFolder)
  const listing=file===null&&!preview
  if(!listing&&!validHairstyle(file))throw problem(400,'请选择有效的 .hair 文件名。')
  // Discovery is strictly read-only, including when the folder is absent.
  for(const path of [root,dir]){
    let stat
    try{stat=await lstat(path)}
    catch(e){
      if(e.code!=='ENOENT')throw e
      if(listing)return {hairstyles:[]}
      throw problem(404,'未找到发型文件夹。')
    }
    if(!stat.isDirectory())throw problem(403,'请使用本地发型文件夹。')
  }
  async function inspectStyle(name){
    try{
      const s=await lstat(join(dir,name),{bigint:true})
      if(s.isFile())return {size:Number(s.size),updated:Number(s.mtimeMs),version:version(s)}
    }catch(e){if(!['ENOENT','ELOOP','EACCES'].includes(e.code))throw e}
  }
  if(listing)return {hairstyles:await hairstyleRows(await readdir(dir),inspectStyle)}
  const style=await inspectStyle(file)
  checkHairstyle(style,expected)
  const name=preview?hairstylePreview(file):file
  const selected=preview?await inspectStyle(name):style
  if(!selected)throw problem(404,'未找到发型缩略图。')
  const handle=await open(join(dir,name),constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK)
  try{
    const stat=await handle.stat({bigint:true})
    if(!stat.isFile())throw problem(404,'未找到发型文件。')
    if(stat.size>hairstyleLimit(preview))throw problem(413,'发型文件过大。')
    if(version(stat)!==selected.version)throw hairstyleChanged()
    const bytes=Buffer.alloc(Number(stat.size))
    for(let pos=0;pos<bytes.length;){
      const {bytesRead}=await handle.read(bytes,pos,bytes.length-pos,pos)
      if(!bytesRead)throw hairstyleChanged()
      pos+=bytesRead
    }
    if(version(stat)!==version(await handle.stat({bigint:true})))throw hairstyleChanged()
    checkHairstyle(await inspectStyle(file),expected)
    return hairstyleBytes(bytes,preview)
  }finally{await handle.close()}
}

async function save(dir,file,expected,bytes){
  const exporting=file.endsWith('.glb')
  if(exporting){
    if(expected)throw problem(409,'GLB 导出需要使用新的文件名。')
    validateGlb(file,bytes)
  }
  const hasThumbnail=!exporting&&await validate(bytes,digest)
  const dest=join(dir,file),tmp=join(dir,'.'+randomUUID()+'.tmp')
  await writeFile(tmp,bytes,{flag:'wx',mode:0o600,flush:true}).catch(async e=>{
    if(e.code!=='EEXIST')await unlink(tmp).catch(()=>{})
    throw e
  })
  try{
    if(expected){
      // Dev and preview can be running together. Serialize the version
      // check and replacement across processes using an exclusive link.
      const lock=join(dir,'.'+digest(file.normalize().toLowerCase())+'.lock')
      await link(tmp,lock)
      try{
        const s=await lstat(dest,{bigint:true}).catch(e=>{if(e.code==='ENOENT')throw conflict();throw e})
        if(!s.isFile()||version(s)!==expected)throw conflict()
        await rename(tmp,dest)
      }finally{await unlink(lock)}
    }else{
      // Publish the complete file only if the name is still free.
      await link(tmp,dest)
      await unlink(tmp)
    }
    return metadata(file,await lstat(dest,{bigint:true}),hasThumbnail)
  }catch(e){
    if(e.code==='EEXIST')throw problem(409,'该项目名称已被使用，请换一个名称。')
    throw e
  }finally{await unlink(tmp).catch(()=>{})}
}

export function projectMiddleware(dir=humanoitPaths().projects){
  return async(req,res)=>{
    res.setHeader('Cache-Control','no-store')
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Cross-Origin-Resource-Policy','same-origin')
    const json=(value,status=200)=>{
      res.writeHead(status,{'Content-Type':'application/json'})
      res.end(JSON.stringify(value))
    }
    try{
      const {host,origin}=req.headers
      const local=/^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(host)&&
        ['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)
      const url=new URL(req.url,'http://localhost')
      const file=url.searchParams.get('file')
      const preview=url.searchParams.get('thumbnail')==='1'&&req.method==='GET'
      const image=url.pathname==='/'&&preview&&req.headers['sec-fetch-site']==='same-origin'&&req.headers['sec-fetch-dest']==='image'
      if(!local||(!image&&req.headers['x-humanoit']!=='projects')||
        ((origin!==undefined||req.method!=='GET')&&origin!==(req.socket.encrypted?'https://':'http://')+host))
        throw problem(403,'请使用本地 Humanoit 编辑器。')
      if(url.pathname==='/hairstyles'){
        if(req.method!=='GET')throw problem(405,'发型文件夹为只读。')
        const result=await hairstyles(dir,file,preview,req.headers['x-project-version'])
        if(file===null)return json(result)
        res.setHeader('Content-Type',preview?'image/jpeg':'application/octet-stream')
        return res.end(result)
      }
      if(url.pathname!=='/')throw problem(404,'未知的项目请求。')
      const listing=req.method==='GET'&&file===null&&!preview
      const exporting=req.method==='POST'&&file?.endsWith('.glb')&&validAsset(file)
      const mesh=req.method==='GET'&&!preview&&url.searchParams.get('mesh')==='1'
      if(mesh&&!validAsset(file))throw problem(400,'请选择 OBJ 或 GLB 文件名。')
      if(!mesh&&!listing&&!exporting&&!valid(file))throw problem(400,'请选择有效的项目文件名。')
      await mkdir(dir,{recursive:true,mode:0o700})
      if(!(await lstat(dir)).isDirectory())throw problem(403,'请使用本地 Projects 目录。')
      if(listing)return json({projects:await list(dir)})
      if(req.method==='GET'){
        const {row,bytes}=await inspect(dir,file,true)
        res.setHeader('X-Project-Version',row.version)
        res.setHeader('X-Project-Updated',String(row.updated))
        if(preview){
          const jpg=thumbnail(unzipSync(bytes,{filter:f=>f.name==='thumbnail.jpg'&&f.originalSize<=512000}))
          if(!jpg)throw problem(404,'无可用预览。')
          res.setHeader('Content-Type','image/jpeg')
          return res.end(jpg)
        }
        res.setHeader('Content-Type','application/octet-stream')
        return res.end(bytes)
      }
      if(req.method!=='POST'||!exporting&&!file.endsWith('.humanoit')||req.headers['content-type']!=='application/octet-stream')
        throw problem(400,'请保存为 .humanoit 项目。')
      const chunks=[]
      let size=0
      for await(const chunk of req){
        size+=chunk.length
        if(size>limit)throw problem(413,'项目超出 256 MB 上限。')
        chunks.push(chunk)
      }
      json(await save(dir,file,req.headers['x-project-version'],Buffer.concat(chunks)))
    }catch(e){
      if(res.destroyed)return
      if(e.status)return json({error:e.message},e.status)
      if(['ENOENT','ELOOP'].includes(e.code))return json({error:'未找到项目。'},404)
      if(e.code==='ENOSPC')return json({error:'磁盘空间不足，无法保存此项目。'},507)
      json({error:'无法访问 Humanoit Projects 文件夹。'},500)
    }
  }
}
function setup(server){server.middlewares.use('/api/humanoit/projects',projectMiddleware())}
export const projects={name:'humanoit-projects',configureServer:setup,configurePreviewServer:setup}
