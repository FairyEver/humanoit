import {randomUUID} from 'node:crypto'
import {join,dirname} from 'node:path'
import {rename,mkdir,mkdtemp,rm,lstat,realpath} from 'node:fs/promises'
import {characterPackages,generatedKeys,managedFolder} from './character-catalog.mjs'
import {privateDirectory,fetchSources,SetupError} from './character-download.mjs'
import {managed} from './package-catalog.mjs'
import {readPackFile,readMountedFile,readMountedModel} from './package-store.mjs'

const bodyKey='Runtime/epic/form-v1.bin'
export async function inspectCharacter(pack,root,signal,source){
  const present=[]
  // Bound peak memory. No scripts, interpreters or network on a status check.
  for(const key of generatedKeys.keys()){
    signal?.throwIfAborted()
    try{await readMountedFile(key,pack,root);present.push(key)}catch{}
  }
  const installed=[]
  for(const id of Object.keys(managed)){
    signal?.throwIfAborted()
    try{
      await readMountedModel(id,pack,root,source)
      installed.push(id)
    }catch{}
  }
  return {present,installed}
}

async function prepare(id,pack,root,signal){
  let check,convert
  if(id==='body'){
    const {convertBody}=await import('./character-body/index.mjs')
    convert=job=>convertBody({...job,source:job.sources['body_model.dna'],output:job.outputs[bodyKey]})
  }else if(id==='head'){
    const mod=await import('./character-head/index.mjs')
    check=mod.checkHead
    convert=job=>mod.convertHead({...job,output:job.outputs['Runtime/head/model-v1.bin']})
  }else if(id==='maps'){
    const mod=await import('./character-maps/index.mjs')
    let body
    try{body=await readMountedFile(bodyKey,pack,root)}
    catch{throw new SetupError('请先设置身体模型，再安装皮肤着色。')}
    check=mod.checkMaps
    convert=job=>mod.convertMaps({...job,body})
  }else if(id==='rig'){
    const mod=await import('./character-rig/index.mjs')
    check=mod.checkRig;convert=mod.convertRig
  }else if(id==='dna'){
    const mod=await import('./character-dna/index.mjs')
    check=mod.checkDna;convert=mod.convertDna
  }else throw new SetupError('不支持的扩展包。请更新伴侣服务。')
  if(check){
    const result=await check({signal})
    if(!result.available)throw new SetupError(result.reason||'请先安装所需的转换工具。')
  }
  return convert
}

async function existing(item,pack,root,signal){
  for(const key of item.outputs){
    signal.throwIfAborted()
    try{await readMountedFile(key,pack,root)}catch{return false}
  }
  return true
}

// Build into a private directory. Only an entire verified group becomes
// visible. Never modify an imported directory or replace its files.
export async function installCharacter(id,{pack,root,progress,signal,receivePack,prepareTools}){
  const item=characterPackages[id]
  if(!Object.hasOwn(characterPackages,id))throw new SetupError('未知的角色资源包。')
  progress({bytes:0,message:'正在检查本地文件…'})
  if(await existing(item,pack,root,signal))return
  if(id!=='maps')await prepareTools?.({signal,
    progress:({message})=>progress({bytes:0,message})})
  const convert=await prepare(id,pack,root,signal)
  await mkdir(root,{recursive:true,mode:0o700})
  const base=await privateDirectory(root,managedFolder)
  const cache=await privateDirectory(base,'sources')
  const sources=await fetchSources(cache,item.sources,{progress,signal,receivePack})
  const temp=await mkdtemp(join(base,'.prepare-'))
  const message=text=>progress({bytes:item.bytes,message:String(text).slice(0,120)})
  try{
    const outputs={}
    for(const key of item.outputs){
      const path=join(temp,key)
      await mkdir(dirname(path),{recursive:true,mode:0o700})
      outputs[key]=path
    }
    signal.throwIfAborted()
    message('正在本机转换…')
    let phase='开始转换'
    try{await convert({sources,outputs,signal,progress:text=>{phase=text;message(text)}})}
    catch(error){
      signal.throwIfAborted()
      if(error instanceof SetupError)throw error
      const code=['EPERM','EACCES','ENOSPC','ENAMETOOLONG','EBUSY','EROFS','ENOENT','EEXIST'].includes(error.code)?' ('+error.code+')':''
      throw new SetupError('转换 '+item.title+' 在“'+phase+'”阶段失败'+code+'。已验证的源文件已保留。')
    }
    message('正在校验生成的文件…')
    for(const key of item.outputs){
      try{await readPackFile(key,temp)}
      catch{throw new SetupError('输出不兼容（'+key+'）。现有文件已保留。')}
    }
    const target=join(base,id),previous=target+'.previous-'+randomUUID()
    const current=await lstat(target).catch(e=>{if(e.code!=='ENOENT')throw e})
    signal.throwIfAborted()
    if(current){
      if(!current.isDirectory()||await realpath(target)!==target)throw new SetupError('角色资源包目标位置异常。')
      await rename(target,previous)
    }
    try{await rename(temp,target)}
    catch(error){if(current)await rename(previous,target);throw error}
  }finally{await rm(temp,{recursive:true,force:true})}
}
