import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {providerConfig} from './api-keys.mjs'

// Hair Studio's concept service caches paid designs and adds wig instructions.
// This endpoint deliberately keeps no image or job files.
const model='gemini-nano-banana-3'
const instructions=`Convert this unwrapped lip material atlas into one registered grayscale micro-height texture.
The top half goes from the upper rim down to contact. The bottom half goes from contact down to the lower rim.
Keep every feature in its exact position, with both bands edge to edge. Do not mirror, crop, rotate, pad or redraw the mouth.
Output only scalar relief in grayscale. Use 128 gray for level tissue, darker for grooves, lighter for raised ridges.
Retain the location, direction and branching of real folds. Fill uncertain patches with subtle irregular fine detail.
Remove pigment, reflections, lighting, shading and large volume. Keep the center boundary neutral with no line or gap.
No face, teeth, text, frame, regular stripes or color normal maps.`
const missing='请在设置 → Nano Banana 中添加你的 Gemini 密钥。'
const badChart='预期从编辑器收到标准化的唇部图表。'
const signature=Buffer.from('89504e470d0a1a0a0000000d49484452','hex')
function chartPart(chart){
  const prefix='data:image/png;base64,'
  if(typeof chart!=='string'||chart.length>900000||!chart.startsWith(prefix))throw Error(badChart)
  const data=chart.slice(prefix.length),bytes=Buffer.from(data,'base64')
  // The client re-encodes a 512×256 atlas at Google's supported 16:9 ratio.
  if(data!==bytes.toString('base64')||bytes.length<57||!bytes.subarray(0,16).equals(signature)||
    bytes.readUInt32BE(16)!==512||bytes.readUInt32BE(20)!==288||
    !bytes.subarray(-12).equals(Buffer.from('0000000049454e44ae426082','hex')))throw Error(badChart)
  return {inlineData:{mimeType:'image/png',data}}
}
export function createLipService(env,fetcher=fetch){
  const project=env.FORMA_GOOGLE_PROJECT?.trim()
  // Prevent a replay from creating another paid operation. Keep only IDs.
  const seen=new Map()
  const disabled='请在设置 → Nano Banana 中启用唇部贴图。'
  function enabled(){
    const options=env.integrations
    return options?.geminiEnabled!==false&&options?.geminiLips!==false
  }
  async function height({requestId,chart},disconnect){
    if(!enabled())throw Error(disabled)
    const key=env.GEMINI_API_KEY?.trim()
    if(!key&&!project)throw Error(missing)
    const part=chartPart(chart)
    if(typeof requestId!=='string'||!/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(requestId))throw Error('无效的操作 ID。')
    const signal=AbortSignal.any([AbortSignal.timeout(150000),...(disconnect?[disconnect]:[])])
    signal.throwIfAborted()
    const token=key?null:env.FORMA_GOOGLE_TOKEN||(await promisify(execFile)('gcloud',['auth','print-access-token'],{signal})
      .catch(()=>{throw Error('请为所选 Gemini 项目登录 gcloud。')})).stdout.trim()
    const url=key?'https://generativelanguage.googleapis.com/v1beta/models/':
      'https://aiplatform.googleapis.com/v1/projects/'+encodeURIComponent(project)+'/locations/global/publishers/google/models/'
    const headers=key?{'x-goog-api-key':key}:{Authorization:'Bearer '+token}
    const body=JSON.stringify({
      contents:[{role:'user',parts:[part,{text:instructions}]}],
      generationConfig:{responseModalities:['TEXT','IMAGE'],imageConfig:{aspectRatio:'16:9',imageSize:'1K'}}
    })
    const now=Date.now()
    for(const [id,ts] of seen)if(now-ts>3600000)seen.delete(id)
    if(seen.has(requestId))throw Error('此请求已提交。请检查之前的结果。')
    seen.set(requestId,now)
    let response,data
    try{
      response=await fetcher(url+model+':generateContent',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body,signal,redirect:'error'})
      if(response.ok)data=await response.json()
    }catch{
      if(disconnect?.aborted)throw Error('已取消。')
      throw Error('Google 未返回可用回复。重试前请先检查之前的请求。')
    }
    // Provider errors can echo credentials or image bytes. Never forward them.
    if(response.status===429)throw Error('Nano Banana 配额已用尽。请检查 Gemini 的计费与速率限制。')
    if([401,403].includes(response.status))throw Error('请检查你的 Gemini 密钥和 Google 图像生成访问权限。')
    if(!response.ok)throw Error('Nano Banana 请求失败（HTTP '+response.status+'）。')
    const parts=data?.candidates?.[0]?.content?.parts
    const pic=Array.isArray(parts)&&parts.find(p=>p?.inlineData&&!p.thought)?.inlineData
    if(!pic||!['image/png','image/jpeg','image/webp'].includes(pic.mimeType)||typeof pic.data!=='string'||
      !pic.data.length||pic.data.length>12e6||!/^[a-zA-Z0-9+/]+={0,2}$/.test(pic.data))throw Error('Google 未返回可用的高度图。')
    return {image:'data:'+pic.mimeType+';base64,'+pic.data}
  }
  return {get status(){
    if(!enabled())return {available:false,message:disabled}
    return env.GEMINI_API_KEY?.trim()||project?{available:true}:{available:false,message:missing}
  },height}
}

export function lipMiddleware(service){
  return async(req,res)=>{
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Content-Type','application/json')
    const abort=new AbortController()
    res.once('close',()=>{if(!res.writableEnded)abort.abort()})
    try{
      const {host,origin}=req.headers
      if(!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host)||!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)||
        req.headers['x-forma']!=='lips'||origin&&origin!=='http://'+host&&origin!=='https://'+host)throw Error('仅允许本地编辑器访问。')
      if(req.method==='GET'&&req.url==='/status')return res.end(JSON.stringify(service.status))
      if(req.method!=='POST'||req.url!=='/height'||!/^application\/json(?:;|$)/i.test(req.headers['content-type']))throw Error('未知的唇部请求。')
      const chunks=[]
      let size=0
      for await(const c of req){
        size+=c.length
        if(size>901000)throw Error(badChart)
        chunks.push(c)
      }
      let input
      try{input=JSON.parse(Buffer.concat(chunks))}catch{throw Error(badChart)}
      const data=await service.height(input??{},abort.signal)
      res.end(JSON.stringify(data))
    }catch(err){
      if(res.destroyed)return
      res.statusCode=400
      res.end(JSON.stringify({error:err.message}))
    }
  }
}
function setup(server){
  const env=providerConfig(server)
  server.middlewares.use('/api/forma-lips',lipMiddleware(createLipService(env)))
}
export const lipService={name:'forma-lips',configureServer:setup,configurePreviewServer:setup}
