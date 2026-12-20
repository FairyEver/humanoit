import {createHash} from 'node:crypto'
import {SetupError} from '../character-download.mjs'
import files from '../pack-files.json' with {type:'json'}
import {repackArchive} from './archive.mjs'

const digest=bytes=>createHash('sha256').update(bytes).digest('hex')

export function verifiedOutput(key,data){
  if(!Object.hasOwn(files,key))throw Error('未知的生成文件。')
  const record=files[key]
  const matches=bytes=>bytes.length===record.bytes&&digest(bytes)===record.sha256
  if(matches(data))return data
  // The fast path usually succeeds. A different local deflater may have
  // produced the right payload in a different container. Never trust either
  // encoding unless the final bytes exactly match our release.
  let packed
  try{packed=repackArchive(key,data)}catch{} // Corrupt or oversized stream.
  if(packed&&matches(packed))return packed
  throw new SetupError('生成的文件 '+key.split('/').pop()+' 在 '+process.platform+' '+process.arch+
    ' 上校验失败。收到 '+data.length+' 字节，预期 '+record.bytes+' 字节。SHA-256 '+digest(data)+'。已验证的下载内容已保留。')
}

export function pythonFailure(label,error){
  // Do not expose exception text, commands, private paths or job input.
  const reason=error.killed?'超时':Number.isInteger(error.code)?'退出码 '+error.code:
    error.code==='ERR_CHILD_PROCESS_STDIO_MAXBUFFER'?'输出过大':'进程错误'
  const line=String(error.stderr??'').matchAll(/convert\.py", line (\d+)/g)
  const where=Array.from(line).at(-1)?.[1]
  return new SetupError(label+' 转换在 '+process.platform+' '+process.arch+' 上失败（Python '+reason+
    (where?'，转换器第 '+where+' 行':'')+'）。已验证的下载内容已保留。')
}
