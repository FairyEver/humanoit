// The terminal verifies either the download or this installed entry point.
// cli-build.mjs embeds releaseFiles, the expected hashes of all other files.
import {createHash} from 'node:crypto'
import {cp,lstat,mkdir,mkdtemp,readFile,realpath,rename,rm,rmdir} from 'node:fs/promises'
import {homedir,tmpdir} from 'node:os'
import {basename,dirname,join} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'

const windows=process.platform==='win32'
const quote=value=>"'"+value.replaceAll("'",windows?"''":"'\\''")+"'"

async function prepareTools(release){
  const load=name=>import(pathToFileURL(join(release,'services',name)))
  const [{companionPaths},{availableMountedFiles},{missingCharacter}]=await Promise.all([
    load('humanoit-home.mjs'),load('package-store.mjs'),load('character-catalog.mjs')
  ])
  const {pack,root}=companionPaths()
  if(!missingCharacter(await availableMountedFiles(pack,root)).length)return
  const {setupCharacterTools}=await load('character-tools/setup.mjs')
  console.log('正在为角色编辑器准备本地工具…')
  await setupCharacterTools({progress:({message})=>console.log(message)})
  console.log('请在编辑器中选择“下载”，查看并安装角色文件和解码器。')
}

const digest=bytes=>createHash('sha256').update(bytes).digest('hex')
const entry=fileURLToPath(import.meta.url)
const source=dirname(entry)

function restartCommand(release,hash){
  const node=quote(process.execPath)
  if(windows)return "& { $entry="+quote(join(release,'install.mjs'))+
    "; if ((Get-FileHash -Algorithm SHA256 -LiteralPath $entry).Hash -ne '"+hash+
    "') { throw '伴侣服务已变更，请使用编辑器提供的命令。' }; & "+node+" $entry }"
  const check=process.platform==='linux'?'sha256sum':'shasum -a 256'
  return "(cd "+quote(release)+" && echo '"+hash+"  install.mjs' | "+check+" -c - && exec "+node+" ./install.mjs)"
}

async function existing(path){
  try{return await lstat(path)}
  catch(error){if(error.code!=='ENOENT')throw error}
}

async function verifyExisting(release,installerHash){
  // Check the actual files before importing any installed module. Keep user
  // data and unrelated files untouched even if a check fails.
  try{
    const hashes={...releaseFiles,'install.mjs':installerHash}
    for(const [name,hash] of Object.entries(hashes)){
      const file=join(release,name)
      if(await realpath(file)!==file||!(await lstat(file)).isFile()||digest(await readFile(file))!==hash)
        throw Error('文件已变更')
    }
  }catch{
    throw Error('本地副本已变更。请将 '+release+' 移开后重试。')
  }
}

async function install(root){
  const temp=dirname(source)
  if(basename(source)!=='Humanoit Companion'||!/^humanoit\.[a-zA-Z0-9]{8,32}$/.test(basename(temp))||
    dirname(temp)!==await realpath(tmpdir()))throw Error('请使用编辑器提供的安装命令。')
  const archive=join(temp,'companion.zip')
  const version=digest(await readFile(archive)).slice(0,16)
  await mkdir(root,{recursive:true,mode:0o700})
  const release=join(await realpath(root),version)
  if(!await existing(release)){
    const stage=await mkdtemp(join(root,'.install-'))
    try{
      await cp(source,stage,{recursive:true})
      // Another terminal can finish the same install first. Verify its files too.
      try{await rename(stage,release)}
      catch(error){if(!['EEXIST','ENOTEMPTY'].includes(error.code))throw error}
    }finally{await rm(stage,{recursive:true,force:true})}
  }
  process.chdir(release)
  await rm(source,{recursive:true})
  await rm(archive)
  await rmdir(temp).catch(()=>{}) // The shell or OS may still hold the directory open.
  return release
}

async function start(){
  const [major,minor]=process.versions.node.split('.').map(Number)
  if(major<22||major===22&&minor<12)throw Error('请安装 Node.js 22.12 或更高版本后重试。')
  // Same data root and absolute-path rule as services/humanoit-home.mjs.
  // Resolved here because no installed module may load before verifyExisting
  // has checked it. Reject a relative root before anything is written.
  const home=process.env.HUMANOIT_HOME
  if(home&&!(windows?/^(?:[A-Za-z]:[\\/]|[\\/]{2})/.test(home):home.startsWith('/')))
    throw Error('HUMANOIT_HOME 必须是绝对路径。')
  const root=join(home||join(homedir(),'Humanoit'),'Companion')
  const restart=/^[a-f0-9]{16}$/.test(basename(source))&&dirname(source)===await realpath(root)
  const installerHash=digest(await readFile(entry))
  const release=restart?source:await install(root)
  await verifyExisting(release,installerHash)
  process.chdir(release)
  console.log((restart?'正在从以下位置启动 Humanoit 伴侣服务：':'Humanoit 伴侣服务已安装至：')+release)
  // The release can already be present if setup was interrupted. Only a
  // completed tools pass earns the marker, independent of the editor files.
  const marker=join(release,'.setup-complete')
  const ready=await existing(marker)
  if(!ready){
    await prepareTools(release)
    await mkdir(marker,{recursive:true})
  }else if(!ready.isDirectory())throw Error('意外的设置标记：'+marker)
  console.log('请保持此窗口打开。返回编辑器并在提示时点击“连接”。按 Ctrl+C 可停止。')
  console.log('稍后如需重新启动，请运行 '+restartCommand(release,installerHash))
  const {startCompanion}=await import(pathToFileURL(join(release,'companion/main.mjs')))
  await startCompanion(release)
}
start().catch(error=>{console.error('伴侣服务设置失败。'+error.message);process.exitCode=1})
