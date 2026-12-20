// The caller supplies a pinned source cache and new staging destinations.
// No interpreter, external command or output path comes from the editor.
import {execFile} from 'node:child_process'
import {mkdir,mkdtemp,readFile,rm,lstat,open} from 'node:fs/promises'
import {dirname,isAbsolute,join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {fileURLToPath} from 'node:url'
import {promisify} from 'node:util'
import {checkPython} from '../character-head/index.mjs'
import {conversionEnv} from '../character-tools/python.mjs'
import {verifiedOutput,pythonFailure} from '../character-tools/results.mjs'
import pins from '../character-pins.json' with {type:'json'}

const script=fileURLToPath(new URL('./convert.py',import.meta.url))
const run=promisify(execFile)
const recipe=pins.groups.rig
const runtime=signal=>checkPython({signal,modules:['numpy']})

export async function checkRig({signal}={}){
  const {available,reason}=await runtime(signal)
  return available?{available}:{available,reason}
}

export async function convertRig({sources,outputs,signal,progress=()=>{}}){
  signal?.throwIfAborted()
  const destinations=new Set()
  for(const key of recipe.outputs){
    const path=outputs[key]
    if(!path||!isAbsolute(path)||destinations.has(resolve(path))||
       await lstat(path).catch(e=>{if(e.code!=='ENOENT')throw e}))
      throw Error('需要为 '+key+' 指定新的、互不相同的绑定暂存路径')
    destinations.add(resolve(path))
  }
  const inputs={}
  for(const name of recipe.inputs){
    const path=sources[name]
    if(!path||!isAbsolute(path))throw Error('缺少绑定输入：'+name)
    const stat=await lstat(path)
    if(!stat.isFile()||stat.size!==pins.inputs[name].bytes)throw Error('绑定输入不兼容：'+name)
    inputs[name]={path,sha256:pins.inputs[name].sha256}
  }
  const {available,python,reason}=await runtime(signal)
  if(!available)throw Error(reason)
  const scratch=await mkdtemp(join(tmpdir(),'humanoit-rig-'))
  const staged=Object.fromEntries(recipe.outputs.map((key,i)=>[key,join(scratch,String(i))]))
  const writes=[]
  try{
    progress('正在准备蒙皮权重与面部适配数据')
    signal?.throwIfAborted()
    const task=run(python,['-IB',script],{signal,cwd:scratch,env:conversionEnv(),windowsHide:true,timeout:180000})
    task.child.stdin?.on('error',()=>{}) // The task below reports early Python exit.
    task.child.stdin?.end(JSON.stringify({sources:inputs,outputs:staged}))
    await task.catch(error=>{throw pythonFailure('绑定',error)})
    progress('正在检查绑定与姿势数据')
    for(const [key,path] of Object.entries(staged)){
      signal?.throwIfAborted()
      const data=verifiedOutput(key,await readFile(path,{signal}))
      await mkdir(dirname(outputs[key]),{recursive:true,mode:0o700})
      const file=await open(outputs[key],'wx',0o600)
      writes.push(outputs[key])
      try{await file.writeFile(data,{signal})}
      finally{await file.close()}
    }
    signal?.throwIfAborted()
  }catch(error){
    await Promise.all(writes.map(path=>rm(path,{force:true})))
    signal?.throwIfAborted()
    throw error
  }finally{
    await rm(scratch,{recursive:true,force:true,maxRetries:3})
  }
}
