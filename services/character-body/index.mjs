// Local converter for the single body_model.dna revision listed in the
// character catalog. The caller owns staging and final installation.
import {constants} from 'node:fs'
import {mkdir,open,unlink} from 'node:fs/promises'
import {endianness} from 'node:os'
import {dirname,isAbsolute} from 'node:path'
import {setImmediate as yieldTask} from 'node:timers/promises'
import {decodeBody,bodyInput} from './dna.mjs'
import {surface,masks} from './geometry.mjs'
import {rig} from './rig.mjs'
import {encodeBody} from './archive.mjs'

async function readSource(path,signal){
  const file=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK)
  try{
    const info=await file.stat()
    if(!info.isFile()||info.size!==bodyInput.bytes)throw Error('身体模型大小或文件类型异常。')
    return decodeBody(await file.readFile({signal}))
  }finally{await file.close()}
}

export async function convertBody({source,output,signal,progress=()=>{}}){
  if(!isAbsolute(source)||!isAbsolute(output))throw Error('源 DNA 和暂存身体归档需要绝对路径。')
  if(endianness()!=='LE')throw Error('身体转换器需要小端序机器。')
  async function step(message){
    signal?.throwIfAborted()
    progress(message)
    await yieldTask(undefined,{signal})
  }

  await step('正在校验身体模型')
  const dna=await readSource(source,signal)
  await step('正在准备身体表面与区域遮罩')
  const mesh=surface(dna),regions=masks(dna)
  await step('正在构建骨架与变形权重')
  const skeleton=rig(dna)
  await step('正在校验收缩身体归档')
  const bytes=encodeBody(dna,{...mesh,...skeleton,masks:regions.masks},regions.regionNames)
  await step('正在写入已验证的身体归档')
  await mkdir(dirname(output),{mode:0o700,recursive:true})
  const file=await open(output,'wx',0o600)
  try{
    try{await file.writeFile(bytes,{signal})}
    finally{await file.close()}
    signal?.throwIfAborted()
  }catch(error){
    await unlink(output)
    throw error
  }
}
