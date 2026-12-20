import {spawn} from 'node:child_process'
import {voiceCommand,voiceInstalled} from '../companion/native.mjs'
const local=/^(localhost|127\.0\.0\.1|\[::1\])(:\d{1,5})?$/i
const limit=16000*4*600

function install(server){
  let running
  server.httpServer?.once('close',()=>running?.kill())
  server.middlewares.use('/api/voice/bake',async(req,res)=>{
    res.setHeader('Cache-Control','no-store')
    function error(code,message){
      if(res.destroyed||res.writableEnded)return
      res.writeHead(code,{'Content-Type':'text/plain'})
      res.end(message)
    }
    const {host,origin}=req.headers
    if(!local.test(host)||!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)||
      origin&&origin!=='http://'+host&&origin!=='https://'+host)return error(403,'仅允许本地请求。')
    if(req.method!=='POST'||req.headers['content-type']!=='application/octet-stream')return error(400,'需要单声道 PCM 音频。')
    if(!voiceInstalled())
      return error(503,'缺少本地 MetaHuman 模型或 Python 环境。请检查 ~/Humanoit/PrivateAssets/Speech/ 及其 .venv。')
    const chunks=[]
    let size=0
    try{
      for await(const chunk of req){
        if((size+=chunk.length)>limit)return error(413,'请选择不超过 10 分钟的录音。')
        chunks.push(chunk)
      }
    }catch{return error(400,'音频传输中断。')}
    if(size<1280||size%4)return error(400,'请选择更长的录音。')
    if(running)return error(409,'另一个语音正在烘焙中，请在其完成后重试。')
    const {program,args,options}=voiceCommand
    const child=running=spawn(program,args,{...options,timeout:300000})
    res.once('close',()=>{if(!res.writableEnded)child.kill()})
    const output=[]
    child.stdout.on('data',buf=>output.push(buf))
    child.stderr.on('data',buf=>(server.config?.logger??console).warn(buf.toString().slice(0,800)))
    child.on('error',()=>error(503,'无法启动本地 MetaHuman 求解器。'))
    child.stdin.on('error',()=>child.kill())
    child.on('close',code=>{
      running=null
      if(res.destroyed||res.writableEnded)return
      if(code!==0)return error(500,'MetaHuman 无法烘焙此录音。请检查本地服务器日志。')
      res.writeHead(200,{'Content-Type':'application/octet-stream'})
      res.end(Buffer.concat(output))
    })
    child.stdin.end(Buffer.concat(chunks))
  })
}
export const voiceService={name:'local-voice-bake',configureServer:install,configurePreviewServer:install}
