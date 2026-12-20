import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {join} from 'node:path'
import {mkdir,readFile,writeFile,rename} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {turnaround} from '../scripts/hair-studio/turnaround.mjs'
import {providerConfig} from './api-keys.mjs'
import {humanoitPaths} from './humanoit-home.mjs'
import {safeHairService} from './safe-hair.mjs'

const tripo='https://openapi.tripo3d.ai/v3'
const hash=x=>createHash('sha256').update(x).digest('hex')
const imageData=x=>{
  const m=typeof x==='string'&&x.match(/^data:image\/(png|jpeg);base64,([\w+/=]+)$/)
  if(!m||m[2].length>26e6)throw Error('请选择 19 MB 以下的 PNG 或 JPEG。')
  return {mimeType:'image/'+m[1],data:m[2]}
}
async function json(fetcher,url,opts){
  const response=await fetcher(url,{...opts,signal:AbortSignal.timeout(150000)})
  const body=await response.json()
  if(!response.ok||body.code){
    let reason=String(body.error?.message||body.message||'服务提供方返回 HTTP '+response.status)
    for(const value of Object.values(opts.headers||{})){
      const secret=value.replace(/^Bearer /,'')
      if(secret)reason=reason.replaceAll(secret,'[redacted]')
    }
    if(response.status===429&&url.includes('googleapis.com')&&/limit:\s*0\b/.test(reason)){
      throw Error('Google 报告 Nano Banana 3 配额为零。请检查 Gemini API 的计费与速率限制，或直接使用现有肖像。')
    }
    throw Error(reason.slice(0,350))
  }
  return body.data??body
}
export function createService(env,dir,fetcher=fetch){
  const project=env.FORMA_GOOGLE_PROJECT
  const model=env.FORMA_TRIPO_MODEL||'v3.5-20261108'
  const pending=new Map()
  async function concept({prompt,variant,reference,key,view='front',portrait=false}){
    const googleKey=env.GEMINI_API_KEY
    if(!googleKey&&!project)throw Error('请在设置 → Nano Banana 中添加你的 Gemini 密钥。')
    if(!prompt?.trim()||prompt.length>1200||!Number.isInteger(variant)||variant<0||variant>3)throw Error('无效的设计请求')
    const token=googleKey?null:env.FORMA_GOOGLE_TOKEN||(await promisify(execFile)('gcloud',['auth','print-access-token']).catch(()=>{throw Error('请为所选 Gemini 项目登录 gcloud。')})).stdout.trim()
    const directions=['Match the description closely.','Explore the sweep of the fringe.','Explore the crown volume and outline.','Explore the layering of the ends.']
    const text='Design a single realistic wearable wig. '+prompt+'. '+directions[variant]+' Preserve every explicit constraint. '+(reference?'Use the reference hairstyle as a starting point. ':'')+'Isolated wig only on an invisible head form. Front view, natural broad studio light, distinct locks, transparent background, full silhouette, square crop with margins. Absolutely no person, skin, face, ears, stand, neck, text, accessories or contact sheet.'
    const parts=reference?[{inlineData:imageData(reference)}]:[]
    if(portrait){
      parts.push({text:[
        'Make one square photorealistic studio portrait of a fictional adult. Single centered front view, level head, shoulders square, neutral expression, camera at eye level.',
        'Keep both eyes, nose, mouth and chin clearly visible. Frame the whole hairstyle, from the crown to every tip, with clean margins around it. Include the shoulders and enough torso for the full hair length.',
        'Soft even daylight, fine strand detail, distinct locks. Use a plain background and shirt that contrast with the ends of the hair. No mannequin, wig stand, hat, text, accessories, collage or additional views.',
        reference?'Use the reference for the hairstyle only. Preserve the cut, texture, color and part except where the requested changes say otherwise.':'',
        'Hairstyle request: '+prompt,
        directions[variant]+' Preserve explicit hairstyle constraints.'
      ].filter(Boolean).join(' ')})
    }else if(key){
      const plan=turnaround({style:prompt,key,views:view==='front'?['front']:['front',view],sideSlot:'left'})
      if(!reference&&view!=='front')throw Error('请先选择正面视图。')
      const blank=await readFile(new URL('../public/hair-bust/'+key+'-'+view+'.png',import.meta.url))
      parts.push({inlineData:{mimeType:'image/png',data:blank.toString('base64')}},
        {text:(reference&&view==='front'?'Image 1 is the style reference. Use image 2 for the blank bust. ':'')+
          plan.prompts.at(-1).prompt+(view==='front'?' '+directions[variant]+' Preserve every explicit constraint.':'')})
    }else parts.push({text})
    const auth=googleKey?{'x-goog-api-key':googleKey}:{Authorization:'Bearer '+token}
    const url=googleKey?'https://generativelanguage.googleapis.com/v1beta/models/gemini-nano-banana-3:generateContent':
      'https://aiplatform.googleapis.com/v1/projects/'+encodeURIComponent(project)+'/locations/global/publishers/google/models/gemini-nano-banana-3:generateContent'
    const result=await json(fetcher,url,{method:'POST',headers:{'Content-Type':'application/json',...auth},body:JSON.stringify({contents:[{role:'user',parts}],generationConfig:{responseModalities:['TEXT','IMAGE'],imageConfig:{aspectRatio:'1:1',imageSize:'1K'}}})})
    const pic=result.candidates?.[0]?.content?.parts?.find(p=>p.inlineData)?.inlineData
    if(!pic)throw Error('Gemini 未返回图像。请修改描述。')
    return {image:'data:'+pic.mimeType+';base64,'+pic.data}
  }
  async function upload(image,headers){
    const {mimeType,data}=imageData(image)
    const form=new FormData()
    form.append('file',new Blob([Buffer.from(data,'base64')],{type:mimeType}),'wig.'+mimeType.split('/')[1])
    const {file_token}=await json(fetcher,tripo+'/files',{method:'POST',headers,body:form})
    if(!file_token)throw Error('Tripo 未返回上传令牌。')
    return file_token
  }
  async function shape({image,key,extra={},sideSlot}){
    const token=env.TRIPO_API_KEY
    if(!token)throw Error('请在设置 → Tripo 中添加你的 Tripo 密钥。')
    const headers={Authorization:'Bearer '+token}
    let route='/generation/image-to-model',body
    if(key){
      const views=['front',...Object.keys(extra)]
      const plan=turnaround({key,views,sideSlot})
      route=plan.endpoint.slice(3)
      body=plan.body
      const images=[image,...Object.values(extra)]
      images.forEach(imageData)
      if(new Set(images).size!==views.length)throw Error('请为每个视角选择不同的图像。')
      const tokens=await Promise.all(images.map(img=>upload(img,headers)))
      if(body.inputs)body.inputs=body.inputs.map((obj,i)=>({[Object.keys(obj)[0]]:tokens[i]}))
      else body.input=tokens[0]
    }else body={model,input:await upload(image,headers),geometry_quality:'standard',face_limit:100000,texture:false,pbr:false}
    const task=await json(fetcher,tripo+route,{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(body)})
    if(!task.task_id)throw Error('缺少 Tripo 任务 ID。重试前请先检查服务提供方状态。')
    return {task:task.task_id}
  }
  function permissions(){
    const flags=env.integrations
    const tripo=flags?.tripoEnabled!==false
    return {hair:flags?.geminiEnabled!==false&&flags?.geminiHair!==false,tripo,
      single:tripo&&flags?.tripoSingle!==false,multi:tripo&&flags?.tripoMulti!==false}
  }
  async function submit(kind,input){
    // Reject disabled requests before reserving a paid operation ID.
    const allowed=permissions()
    if(kind==='concept'){
      if(!allowed.hair)throw Error('请在设置 → Nano Banana 中启用发型设计。')
    }else{
      const multi=input.key&&Object.keys(input.extra||{}).length>0
      if(!(multi?allowed.multi:allowed.single))throw Error('请在设置 → Tripo 中启用'+(multi?'多视图':'单图')+'任务。')
    }
    if(!/^[a-f0-9-]{36}$/.test(input.requestId))throw Error('无效的操作 ID。')
    const id=hash(kind+JSON.stringify(input))
    if(pending.has(id))return pending.get(id)
    const job=(async()=>{
      await mkdir(dir,{recursive:true,mode:0o700})
      const file=join(dir,id+'.json')
      try{await writeFile(file,'{}',{flag:'wx',mode:0o600})}
      catch(e){
        if(e.code!=='EEXIST')throw e
        const record=JSON.parse(await readFile(file,'utf8'))
        if(record.image||record.task)return record
        throw Error('上次提交状态不确定。请在创建新任务前检查服务提供方。')
      }
      const record=await (kind==='concept'?concept:shape)(input)
      await writeFile(file+'.tmp',JSON.stringify(record),{mode:0o600})
      await rename(file+'.tmp',file)
      return record
    })()
    pending.set(id,job)
    try{return await job}finally{pending.delete(id)}
  }
  async function poll(task){
    if(!permissions().tripo)throw Error('请在设置中启用 Tripo 以继续此任务。')
    const key=env.TRIPO_API_KEY
    if(!key||!/^[\w-]{6,120}$/.test(task))throw Error('Tripo 任务无效或缺少 API 密钥。')
    const data=await json(fetcher,tripo+'/tasks/'+task,{headers:{Authorization:'Bearer '+key}})
    if(['failed','cancelled','canceled','expired','banned','unknown'].includes(data.status))throw Error('Tripo 任务状态：'+data.status+'。重新提交前请先检查任务。')
    if(data.status!=='success')return {progress:data.progress||0}
    const url=new URL(data.output.model_url)
    if(url.protocol!=='https:')throw Error('无效的模型 URL')
    const response=await fetcher(url,{signal:AbortSignal.timeout(90000)})
    if(!response.ok||Number(response.headers.get('content-length'))>96e6)throw Error('无法在 96 MB 限制内获取 Tripo 模型。')
    const bytes=Buffer.from(await response.arrayBuffer())
    if(bytes.length>96e6||bytes.toString('ascii',0,4)!=='glTF')throw Error('预期从 Tripo 获取二进制 GLB。')
    return bytes
  }
  return {submit,poll,get status(){
    const allowed=permissions()
    return {concept:allowed.hair&&!!(env.GEMINI_API_KEY||project),shape:allowed.tripo&&!!env.TRIPO_API_KEY,
      single:allowed.single,multi:allowed.multi,model,mannequin:'P2-20260801'}
  }}
}
function setup(server){
  const env=providerConfig(server)
  const service=createService(env,humanoitPaths().hairJobs)
  const safe=safeHairService()
  // A closed panel can resume its job. A stopped Companion releases its workers.
  server.httpServer?.once('close',safe.close)
  server.trackBackgroundJob?.(()=>safe.busy)
  server.middlewares.use('/api/forma-hair',async(req,res)=>{
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Content-Type','application/json')
    try{
      if(!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host)||!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)||req.headers['x-forma']!=='hair'||(req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host))throw Error('仅允许本地编辑器访问')
      if(req.method==='GET'&&req.url==='/status'){
        const safeHairSetup=safe.setupStatus
        return res.end(JSON.stringify({...service.status,safeHair:safeHairSetup.state==='ready',safeHairSetup}))
      }
      if(req.method!=='POST'||!['/concept','/shape','/poll','/safe-setup','/safe-start','/safe-poll'].includes(req.url))throw Error('未知的发型请求')
      const chunks=[]
      let size=0
      const limit=['/safe-poll','/safe-setup'].includes(req.url)?1024:req.url==='/shape'?105e6:27e6
      for await(const c of req){size+=c.length;if(size>limit)throw Error('图像过大。');chunks.push(c)}
      const input=JSON.parse(Buffer.concat(chunks))
      if(req.url==='/safe-setup'){
        const safeHairSetup=safe.install(input)
        return res.end(JSON.stringify({safeHair:safeHairSetup.state==='ready',safeHairSetup}))
      }
      if(req.url==='/safe-start')return res.end(JSON.stringify(await safe.start(input)))
      if(req.url==='/safe-poll'){
        const result=await safe.poll(input)
        if(!Buffer.isBuffer(result))return res.end(JSON.stringify(result))
        res.setHeader('Content-Type','application/octet-stream')
        if(Number.isFinite(result.edge))res.setHeader('X-Hair-Edge',String(result.edge))
        return res.end(result)
      }
      const data=req.url==='/poll'?await service.poll(input.task):await service.submit(req.url.slice(1),input)
      if(Buffer.isBuffer(data)){res.setHeader('Content-Type','model/gltf-binary');res.end(data)}
      else res.end(JSON.stringify(data))
    }catch(err){res.statusCode=400;res.end(JSON.stringify({error:err.message}))}
  })
}
export const hairService={name:'forma-hair',configureServer:setup,configurePreviewServer:setup,
  config(){const headers={'Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Embedder-Policy':'require-corp'}
    return {server:{headers},preview:{headers}}}}

