import {execFile} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {constants,accessSync,existsSync,readFileSync,statSync} from 'node:fs'
import {mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {dirname,join,resolve} from 'node:path'
import {createInterface} from 'node:readline'
import {fileURLToPath} from 'node:url'
import {promisify} from 'node:util'
import {humanoitPaths} from './humanoit-home.mjs'
import {hasHairAssets,installHairAssets} from './safe-hair-assets.mjs'
import {hairPython,hairPythonUnsupportedReason,installHairPython} from './safe-hair-python.mjs'
import {hairPackage,packageVerifier,readHairReceipt,templates,writeHairReceipt} from './safe-hair-package.mjs'

const execute=promisify(execFile)
export const hairWorker=fileURLToPath(new URL('../scripts/hair-studio/safe-hair.py',import.meta.url))
const builder=fileURLToPath(new URL('../scripts/hair-studio/build-safe-template.py',import.meta.url))
const externalFiles=[
  'model/source/SAFE-Hair/safe_hair/wild.py','features/dinov2/models/vision_transformer.py',
  'assets/safehair_hair20k.pt','assets/curl_bank.npz','assets/face_landmarker.task',
  'assets/face-parsing/config.json','assets/face-parsing/preprocessor_config.json','assets/face-parsing/model.safetensors'
]
// Environments contain absolute paths and platform-specific wheels. Keep them
// outside the signed application so they survive an upgrade or a moved bundle.
export function managedHairHome(){
  return humanoitPaths().safeHair
}

function complete(path){
  const s=statSync(path,{throwIfNoEntry:false})
  return s?.isFile()&&s.size>0
}
function installed(home,managed){
  try{
    accessSync(hairPython(home),constants.X_OK)
    if(!complete(hairWorker)||!templates.every(file=>complete(join(home,file))))return false
    return managed?hasHairAssets(home):externalFiles.every(file=>complete(join(home,file)))
  }catch{return false}
}

// Both the source editor and Companion require an explicit opt-in before
// running any interpreter outside the managed per-user installation.
function externalHome(){
  if(process.env.HUMANOIT_SAFE_HAIR_HOME)return resolve(process.env.HUMANOIT_SAFE_HAIR_HOME)
}

// Keep provider secrets out of child processes. Windows needs SystemRoot and
// a temp directory even with Python's isolated mode.
export function hairWorkerOptions(cwd,python){
  const env={PATH:process.platform==='darwin'?dirname(python):process.env.PATH,
    MPL_IGNORE_SYSTEM_FONTS:'1',MPLBACKEND:'Agg',LANG:'en_US.UTF-8',TMPDIR:cwd,TMP:cwd,TEMP:cwd}
  for(const name of ['SystemRoot','WINDIR','SystemDrive','ComSpec'])
    if(process.env[name])env[name]=process.env[name]
  return {cwd,env,windowsHide:true,killSignal:'SIGKILL',maxBuffer:512*1024}
}

async function runCheck(home,progress,script,args,label,signal){
  // Node owns the scratch directory, including when the worker is killed.
  // Build on the destination volume for atomic file replacements on Windows.
  const root=script===builder?join(home,'assets'):tmpdir()
  const cwd=await mkdtemp(join(root,'.humanoit-hair-check-'))
  try{
    const child=execute(hairPython(home),['-IBu',script,...args,home],{
      ...hairWorkerOptions(cwd,hairPython(home)),signal,timeout:35*60*1000
    })
    let ready,problem
    createInterface({input:child.child.stdout}).on('line',line=>{
      let result
      try{result=JSON.parse(line)}catch{return}
      if(result.stage==='ready')ready=result
      else if(result.stage==='error')problem=result.message
      else if(typeof result.message==='string')progress({message:result.message})
    })
    try{await child}catch(e){
      signal?.throwIfAborted()
      if(e.killed)throw Error(label+'超时。请重试设置。')
      throw Error(problem||label+'失败。请检查本地 Python 安装后重试。')
    }
    if(!ready)throw Error(problem||label+'未完成。')
    return ready
  }finally{await rm(cwd,{recursive:true,force:true,maxRetries:3})}
}

async function provision(home,progress,signal){
  progress({message:'正在设置 Python 与本地依赖…'})
  await installHairPython(home,{progress,signal})
  progress({message:'正在检查模型文件…'})
  await installHairAssets(home,{progress,signal})
  progress({message:'正在本机构建头部模板…'})
  await runCheck(home,progress,builder,[],'构建头部模板',signal)
  progress({message:'正在测试模型与计算设备…'})
  const {backend}=await runCheck(home,progress,hairWorker,['--probe'],'测试 SAFE-Hair',signal)
  return backend
}

function readOwner(lock){
  try{
    const pid=Number(readFileSync(lock,'utf8'))
    if(Number.isSafeInteger(pid)&&pid>0){
      process.kill(pid,0)
      return pid
    }
  }catch(e){if(e.code==='EPERM')return true}
  return false
}

// The paired service and source editor can be running on the same computer.
// A crash leaves a stale PID, never a successful installation receipt.
async function claim(home,lock){
  await mkdir(home,{recursive:true,mode:0o700})
  if(!readOwner(lock)&&existsSync(lock)&&Date.now()-statSync(lock).mtimeMs>5000)
    await rm(lock,{force:true})
  try{await writeFile(lock,String(process.pid),{flag:'wx',mode:0o600})}
  catch(e){
    if(e.code!=='EEXIST')throw e
    throw Error('另一个伴侣服务正在设置发型，请在其完成后重试。')
  }
}

const backends=['metal','cuda','cpu']
export function hairSetup({external=externalHome(),home=external||managedHairHome(),signal,
    install=provision,check=installed,unsupported=hairPythonUnsupportedReason()}={}){
  const managed=!external
  const receipt=join(home,'ready.json'),lock=join(home,'install.pid')
  const verify=packageVerifier(home)
  let running,controller,problem,damaged
  function status(){
    if(running)return running
    if(!managed)return check(home,false)?
      {state:'ready',source:'external',message:'正在使用已配置的 SAFE-Hair 运行时。'}:
      {state:'unsupported',message:'请检查 HUMANOIT_SAFE_HAIR_HOME，或移除该覆盖设置并重启以运行设置。'}
    if(unsupported)return {state:'unsupported',message:unsupported}
    if(readOwner(lock))return {state:'installing',message:'另一个伴侣服务正在此电脑上设置发型…'}
    if(existsSync(receipt)){
      try{
        const {backend}=readHairReceipt(home)
        if(check(home,true)&&damaged!==statSync(receipt).mtimeMs)return {state:'ready',backend}
      }catch{}
      problem??='本地发型扩展包不完整或已过时。请查看设置以修复。'
    }
    return {...hairPackage,state:problem?'error':'idle',message:problem}
  }
  async function prepare(){
    if(!managed)return
    try{await verify(signal)}
    catch{
      signal?.throwIfAborted()
      damaged=statSync(receipt,{throwIfNoEntry:false})?.mtimeMs
      problem='SAFE-Hair 未通过完整性校验。请查看设置以修复安装。'
      throw Error(problem)
    }
  }
  async function setup(job,cancelId){
    await claim(home,lock)
    try{
      job.throwIfAborted()
      await rm(receipt,{force:true})
      const backend=await install(home,({message,bytes,totalBytes})=>{
        if(!job.aborted)running={state:'installing',cancelId,message,bytes,totalBytes}
      },job)
      job.throwIfAborted()
      if(!backends.includes(backend)||!check(home,true))throw Error('本地 SAFE-Hair 校验失败。')
      running={state:'installing',message:'正在记录已验证的本地文件…'}
      await writeHairReceipt(home,backend,job)
      damaged=undefined
    }finally{await rm(lock,{force:true})}
  }
  function start(input){
    if(typeof input?.cancel==='string'&&Object.keys(input).length===1){
      if(!running?.cancelId||input.cancel!==running.cancelId)
        throw Error('该安装已完成。请重新查看设置。')
      running={state:'installing',message:'正在停止设置…'}
      controller.abort()
      return running
    }
    if(input?.accepted!==true||input.revision!==hairPackage.revision||Object.keys(input).length!==2)
      throw Error('请查阅并接受当前 SAFE-Hair 条款以开始设置。')
    const current=status()
    if(current.state==='unsupported')throw Error(current.message)
    if(current.state==='ready'||current.state==='installing')return current
    problem=null
    controller=new AbortController()
    const job=signal?AbortSignal.any([signal,controller.signal]):controller.signal
    const cancelId=randomUUID()
    running={state:'installing',cancelId,message:'正在开始设置…'}
    setup(job,cancelId).catch(error=>{
      // Do not expose local filesystem paths or child-process command lines.
      problem=controller.signal.aborted?'设置已取消。继续时将复用已验证的文件。':
        signal?.aborted?'设置被中断，请重新开始以继续。':
        error.code==='ENOSPC'?'可用空间不足。请释放磁盘空间后重试。':
        error.code?'无法写入本地 SAFE-Hair 安装。请检查磁盘空间和权限。':
        error.message
    }).finally(()=>{running=controller=null})
    return running
  }
  return {home,python:hairPython(home),status,start,prepare}
}
