import {createHash} from 'node:crypto'
import {mkdir,readFile,rename,rm,writeFile} from 'node:fs/promises'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {providerConfig} from './api-keys.mjs'

const gemini='https://generativelanguage.googleapis.com/v1beta/models/gemini-nano-banana-3:generateContent'
const tripo='https://openapi.tripo3d.ai/v3'
const requests={generate:19e6,scan:68e6,poll:512}
const taskId=id=>typeof id==='string'&&/^[\w-]{6,120}$/.test(id)
class WizardError extends Error {}
function check(valid,message){
  if(!valid)throw new WizardError(message)
}

function picture(value,scan=false){
  const problem=scan?'请选择有效的 PNG 或 JPEG（12 MiB 以下）。':'请选择有效的 PNG、JPEG 或 WebP。'
  const prefix=typeof value==='string'&&/^data:(image\/(png|jpeg|webp));base64,/.exec(value)
  check(prefix&&(!scan||prefix[2]!=='webp'),problem)
  const data=value.slice(prefix[0].length),bytes=Buffer.from(data,'base64')
  check(data===bytes.toString('base64')&&bytes.length>=12&&(!scan||bytes.length<=12*1024*1024),problem)
  const type=prefix[2]
  check(type==='png'?bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a':
    type==='jpeg'?bytes.subarray(0,3).toString('hex')==='ffd8ff':
    bytes.toString('latin1',0,4)==='RIFF'&&bytes.toString('latin1',8,12)==='WEBP',problem)
  return {mimeType:prefix[1],data}
}

// Never forward provider errors, signed URLs or raw transport errors. They may
// echo submitted images, local paths or credentials.
async function request(fetcher,provider,url,init,limit,binary=false){
  try{
    const response=await fetcher(url,{...init,redirect:'error'})
    const status=response.status
    if(binary)check(response.ok,'Tripo 已完成扫描，但下载失败（HTTP '+status+'）。请继续已保存的任务以获取新的下载链接。')
    check(status!==429,provider+' 配额已用尽。请检查计费与速率限制。')
    check(![401,403].includes(status),'请检查你的 '+provider+' 密钥与服务访问权限。')
    check(response.ok,provider+' 请求失败（HTTP '+status+'）。重试前请先检查任务。')
    const chunks=[]
    let size=0
    for await(const chunk of response.body){
      size+=chunk.length
      check(size<=limit,provider+' 响应过大。')
      chunks.push(chunk)
    }
    const bytes=Buffer.concat(chunks)
    if(binary)return bytes
    const data=JSON.parse(bytes)
    check(data&&!data.code,provider+' 拒绝了该请求。重试前请先检查任务。')
    return data.data??data
  }catch(e){
    if(e instanceof WizardError)throw e
    throw new WizardError(provider+' 未返回可用回复。重试前请先检查之前的任务。')
  }
}

export function createWizardService(env,dir,fetcher=fetch){
  // Reserve before the first upload. An interrupted job may already be paid.
  // Keep only a request digest and (for scans) the task ID needed to resume.
  async function once(input,signal,run){
    const {requestId}=input
    check(typeof requestId==='string'&&/^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(requestId),'无效的操作 ID。')
    const digest=createHash('sha256').update(JSON.stringify(input)).digest('hex')
    const path=join(dir,requestId.toLowerCase()+'.json')
    signal.throwIfAborted()
    await mkdir(dir,{recursive:true,mode:0o700})
    try{await writeFile(path,JSON.stringify({digest}),{flag:'wx',mode:0o600})}
    catch(e){
      if(e.code!=='EEXIST')throw e
      const previous=JSON.parse(await readFile(path,'utf8'))
      check(previous.digest===digest,'操作 ID 已用于其他请求。')
      check(taskId(previous.task),'已提交。重试前请先检查之前的任务。')
      return {task:previous.task}
    }
    // A failed file upload precedes the billable task. Only this case is
    // safe to retry when an operation ID is derived from unchanged inputs.
    let submitted=false,result
    try{result=await run(()=>{signal.throwIfAborted();submitted=true})}
    catch(error){
      if(!submitted)await rm(path)
      throw error
    }
    if(result.task){
      await writeFile(path+'.tmp',JSON.stringify({digest,task:result.task}),{mode:0o600})
      await rename(path+'.tmp',path)
    }
    return result
  }
  async function generate(input,signal){
    const {images,prompt,aspectRatio,imageSize='2K'}=input
    check(env.integrations?.geminiEnabled!==false,'请在设置中启用 Nano Banana。')
    const key=env.GEMINI_API_KEY
    check(key,'请在设置 → Nano Banana 中添加你的 Gemini 密钥。')
    check(typeof prompt==='string'&&prompt.trim()&&prompt.length<=16000,'请提供不超过 16,000 个字符的提示词。')
    check(['9:16','16:9','1:1','3:4','4:3','2:3','3:2'].includes(aspectRatio)&&['1K','2K','4K'].includes(imageSize),'不支持的图像尺寸。')
    check(Array.isArray(images)&&images.length>=1&&images.length<=14,'请选择 1 到 14 张参考图。')
    const parts=images.map(image=>({inlineData:picture(image)}))
    parts.push({text:prompt})
    return once(input,signal,async submit=>{
      submit()
      const result=await request(fetcher,'Gemini',gemini,{
        method:'POST',signal,headers:{'Content-Type':'application/json','x-goog-api-key':key},
        body:JSON.stringify({contents:[{role:'user',parts}],
          generationConfig:{responseModalities:['TEXT','IMAGE'],imageConfig:{aspectRatio,imageSize}}})
      },64e6)
      const pic=result.candidates?.[0]?.content?.parts?.find(p=>p?.inlineData&&!p.thought)?.inlineData
      check(pic&&typeof pic.data==='string','Nano Banana 未返回图像。请检查参考图和提示词。')
      const image='data:'+pic.mimeType+';base64,'+pic.data
      picture(image)
      return {image}
    })
  }
  function authorize(multi){
    const flags=env.integrations
    check(flags?.tripoEnabled!==false,'请在设置中启用 Tripo。')
    if(multi!==undefined)check((multi?flags?.tripoMulti:flags?.tripoSingle)!==false,
      '请在设置 → Tripo 中启用'+(multi?'多视图':'单图')+'任务。')
    const key=env.TRIPO_API_KEY
    check(key,'请在设置 → Tripo 中添加你的 Tripo 密钥。')
    return {Authorization:'Bearer '+key}
  }
  async function scan(input,signal){
    const {requestId,images,nodeId}=input
    check(nodeId===undefined||nodeId==='head'||nodeId==='body','请选择头部或身体扫描。')
    check(images?.front&&Object.keys(images).every(k=>['front','left','back','right'].includes(k)),'请包含正面视图，可选添加侧面和背面视图。')
    const views=Object.entries(images)
    check(new Set(Object.values(images)).size===views.length,'请为每个视图使用不同的图像。')
    const multi=views.length>1
    const headers=authorize(multi)
    const files=views.map(([view,image])=>({view,...picture(image,true)}))
    if(nodeId==='head')check(views.length===2&&images.left,'头部扫描需要经过批准的正面和侧面视图。')
    // The operation ID already includes the node. Keep the exact original
    // receipt digest when an older browser resumes a paid standard scan.
    return once({requestId,images},signal,async submit=>{
      const tokens=await Promise.all(files.map(async({view,mimeType,data})=>{
        const body=new FormData()
        body.append('file',new Blob([Buffer.from(data,'base64')],{type:mimeType}),view+'.'+mimeType.slice(6))
        const uploaded=await request(fetcher,'Tripo',tripo+'/files',{method:'POST',headers,body,signal},1e6)
        check(taskId(uploaded.file_token),'缺少 Tripo 上传令牌。')
        return {[view]:uploaded.file_token}
      }))
      check(authorize(multi).Authorization===headers.Authorization,'上传期间 Tripo 设置发生了变化。')
      const geometry=nodeId==='head'?{geometry_quality:'detailed',face_limit:5000000,export_uv:false}:
        {geometry_quality:'standard',face_limit:100000}
      const body={model:env.FORMA_TRIPO_MODEL||'v3.5-20261108',...geometry,texture:false,pbr:false,
        ...(multi?{inputs:tokens}:{input:tokens[0].front})}
      const url=tripo+'/generation/'+(multi?'multiview':'image')+'-to-model'
      // Once sent, a disconnect cannot cancel billing. Finish reading the
      // task ID for later recovery, even if the browser stopped polling.
      submit()
      const result=await request(fetcher,'Tripo',url,{method:'POST',signal:AbortSignal.timeout(90000),headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(body)},1e6)
      check(taskId(result.task_id),'缺少 Tripo 任务 ID。重试前请先检查任务。')
      return {task:result.task_id}
    })
  }
  async function poll({task},signal){
    check(taskId(task),'无效的 Tripo 任务。')
    const data=await request(fetcher,'Tripo',tripo+'/tasks/'+task,{headers:authorize(),signal},1e6)
    if(data.status!=='success'){
      if(['failed','cancelled','canceled','expired','banned'].includes(data.status))
        throw new WizardError('Tripo 任务状态：'+data.status+'。回执已保存。开始新任务前请先检查现有任务。')
      check(['queued','running','pending','processing','waiting','submitted'].includes(data.status),'Tripo 返回了未知任务状态。请继续此已保存的任务。')
      return {progress:Number.isFinite(data.progress)?Math.max(0,Math.min(100,data.progress)):0}
    }
    const path=data.output?.model_url
    check(URL.canParse(path),'缺少 Tripo 模型 URL。')
    const url=new URL(path)
    // H3.5 returns a signed .com CDN URL even when the API is on .ai.
    // Download the exact provider link without forwarding the API key.
    const trusted=url.hostname==='openapi-dl.data.tripo3d.com'||url.hostname.endsWith('.tripo3d.ai')
    check(url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&trusted,
      '无效的 Tripo 下载主机。扫描已完成且任务已保存。更新 Humanoit 后请继续下载。')
    // Detailed heads can exceed the former 96 MB cap. Match the Projects GLB limit.
    const bytes=await request(fetcher,'Tripo',url.href,{signal},256e6,true)
    check(bytes.length>=20&&bytes.toString('latin1',0,4)==='glTF'&&bytes.readUInt32LE(4)===2&&bytes.readUInt32LE(8)===bytes.length,
      '预期从 Tripo 获取完整的 GLB。')
    return bytes
  }
  return {generate,scan,poll}
}

export function wizardMiddleware(service){
  return async(req,res)=>{
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Content-Type','application/json')
    function fail(status,error){res.statusCode=status;res.end(JSON.stringify({error}))}
    const {host,origin}=req.headers
    if(!/^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(host)||
      !['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)||
      origin!==(req.socket.encrypted?'https://':'http://')+host||req.headers['x-humanoit']!=='wizard')
      return fail(403,'仅允许本地编辑器访问。')
    const route=req.url.slice(1)
    if(req.method!=='POST'||!Object.hasOwn(requests,route)||!/^application\/json(?:;|$)/i.test(req.headers['content-type']))
      return fail(400,'未知的向导请求。')
    const abort=new AbortController()
    res.once('close',()=>{if(!res.writableEnded)abort.abort()})
    try{
      const chunks=[]
      let size=0
      for await(const chunk of req){
        size+=chunk.length
        if(size>requests[route])return fail(413,'请求过大。请使用更小的图像或更少的参考图。')
        chunks.push(chunk)
      }
      let input
      try{input=JSON.parse(Buffer.concat(chunks))}catch{return fail(400,'无效的向导请求。')}
      check(input&&typeof input==='object'&&!Array.isArray(input),'无效的向导请求。')
      const signal=AbortSignal.any([abort.signal,AbortSignal.timeout(180000)])
      const result=await service[route](input,signal)
      if(Buffer.isBuffer(result)){
        res.setHeader('Content-Type','model/gltf-binary')
        return res.end(result)
      }
      res.end(JSON.stringify(result))
    }catch(e){
      if(res.destroyed)return
      if(e instanceof WizardError)return fail(400,e.message)
      fail(500,'无法完成此请求。重试前请检查任务和本地设置。')
    }
  }
}

function setup(server){
  const dir=join(homedir(),'Humanoit','PrivateAssets','Wizard','jobs')
  server.middlewares.use('/api/humanoit/wizard',wizardMiddleware(createWizardService(providerConfig(server),dir)))
}
export const wizardService={name:'humanoit-wizard',configureServer:setup,configurePreviewServer:setup}
