import {validateGlb,validAsset,valid,validate,limit,extensions,problem,conflict} from '../project-file.js'

export async function digest(bytes){
  const hash=await crypto.subtle.digest('SHA-256',bytes)
  return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')
}

async function readHandle(handle){
  const file=await handle.getFile()
  if(file.size>limit)throw problem(413,'请选择小于 256 MB 的项目。')
  const bytes=new Uint8Array(await file.arrayBuffer())
  return {bytes,version:await digest(bytes),updated:file.lastModified}
}

// This adapter only receives the Projects handle. The character pack and
// read-only imports never become write targets.
export function browserProjects(dir,id){
  const permission={mode:'readwrite'}
  async function authorize(){
    if(await dir.queryPermission(permission)!=='granted'&&await dir.requestPermission(permission)!=='granted')
      throw Error('请允许对项目文件夹的读写访问以保存。')
  }
  async function list(){
    const rows=[]
    for await(const handle of dir.values()){
      const file=handle.name
      if(handle.kind!=='file'||!valid(file))continue
      const {lastModified:updated}=await handle.getFile()
      rows.push({file,name:file.replace(extensions,''),updated})
    }
    return rows
  }
  async function read(file){
    if(!valid(file))throw problem(400,'请选择有效的项目文件名。')
    return readHandle(await dir.getFileHandle(file))
  }
  async function readMesh(file){
    if(!validAsset(file))throw problem(400,'请选择 OBJ 或 GLB 文件名。')
    const mesh=await (await dir.getFileHandle(file)).getFile()
    if(mesh.size>limit)throw problem(413,'请选择小于 256 MB 的网格。')
    return mesh
  }
  async function save(file,bytes,expected,signal){
    if(!valid(file)||!file.endsWith('.humanoit'))throw problem(400,'请保存为 .humanoit 项目。')
    if(bytes.byteLength>limit)throw problem(413,'项目超过 256 MB 上限。')
    await validate(bytes,digest)
    return write(file,bytes,expected,signal)
  }
  async function saveGlb(file,bytes,signal){
    validateGlb(file,bytes)
    return write(file,bytes,null,signal)
  }
  async function write(file,bytes,expected,signal){
    const version=await digest(bytes)
    let handle
    try{handle=await dir.getFileHandle(file)}
    catch(e){if(e.name!=='NotFoundError')throw e}
    if(!expected&&handle)throw problem(409,'该项目名称已被使用。请选择其他名称。')
    if(expected&&!handle)throw conflict()
    signal?.throwIfAborted()
    handle??=await dir.getFileHandle(file,{create:true})
    const stream=await handle.createWritable({mode:'exclusive'})
    try{
      // The writable stages data until close. Check again after staging
      // to catch changes by another app while the write was in progress.
      await stream.write(bytes)
      if(expected?(await readHandle(handle)).version!==expected:(await handle.getFile()).size!==0)throw conflict()
      signal?.throwIfAborted()
      await stream.close()
    }catch(e){
      await stream.abort().catch(()=>{})
      throw e
    }
    const saved=await readHandle(await dir.getFileHandle(file))
    if(saved.version!==version)throw conflict()
    return {file,version,updated:saved.updated}
  }
  return {folder:dir.name+'/',id,authorize,saveGlb,list,read,readMesh,save}
}
