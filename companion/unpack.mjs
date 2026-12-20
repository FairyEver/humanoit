// CLI archives contain regular files only. Reject ambiguous names on both
// Windows and POSIX before creating anything on disk.
import {unzipSync} from 'fflate'
import {createHash} from 'node:crypto'
import {lstat,mkdir,mkdtemp,readFile,realpath,rename,rm,writeFile} from 'node:fs/promises'
import {dirname,join} from 'node:path'

const hash=data=>createHash('sha256').update(data).digest('hex')
const prefix='Humanoit Companion/'
export async function unpackRelease(root,item,archive){
  if(archive.length!==item.size||hash(archive)!==item.sha256)throw Error('伴侣服务压缩包校验和不匹配。')
  const seen=new Set()
  let total=0
  const files=unzipSync(archive,{filter({name,originalSize}){
    const parts=name.split('/')
    if(parts.shift()!=='Humanoit Companion'||!parts.length||parts.some(part=>
      !/^[a-zA-Z0-9_-][a-zA-Z0-9_. -]*$/.test(part)||/[. ]$/.test(part)||/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(part))||
      seen.has(name.toLowerCase())||seen.size>=2048||(total+=originalSize)>80_000_000)
      throw Error('意外的伴侣服务压缩包条目。')
    seen.add(name.toLowerCase())
    return true
  }})
  const entry=files[prefix+'install.mjs']
  if(!entry||hash(entry)!==item.installerSha256)throw Error('无效的伴侣服务入口。')
  const first=Buffer.from(entry).toString('utf8').split('\n',1)[0]
  if(!first.startsWith('const releaseFiles='))throw Error('不支持的伴侣服务压缩包。')
  const pins=JSON.parse(first.slice('const releaseFiles='.length))
  if(!pins['companion/main.mjs']||Object.keys(pins).length+1!==seen.size)throw Error('伴侣服务压缩包不完整。')
  pins['install.mjs']=item.installerSha256
  const release=join(root,item.sha256.slice(0,16))
  const stage=await mkdtemp(join(root,'.update-'))
  try{
    for(const [name,pin] of Object.entries(pins)){
      const data=files[prefix+name]
      if(!data||hash(data)!==pin)throw Error('无效的伴侣服务文件。')
      const path=join(stage,name)
      await mkdir(dirname(path),{recursive:true,mode:0o700})
      await writeFile(path,data,{flag:'wx',mode:0o600})
    }
    try{await rename(stage,release)}
    catch(error){if(!['EEXIST','ENOTEMPTY'].includes(error.code))throw error}
    // An interrupted update or a second process may have installed this
    // version already. Check every file before importing from that directory.
    for(const [name,pin] of Object.entries(pins)){
      const path=join(release,name)
      if(await realpath(path)!==path||!(await lstat(path)).isFile()||hash(await readFile(path))!==pin)
        throw Error('已安装的伴侣服务已被更改。')
    }
    return release
  }finally{await rm(stage,{force:true,recursive:true})}
}
