import {web} from '../platform/host.js'
import {localFetch} from '../platform/companion.js'
const offline=web?'连接 Humanoit 伴侣服务以使用 Nano Banana。':'请在本地 Humanoit 服务器上打开编辑器以使用 Nano Banana。'
async function request(route,body,signal){
  let response
  try{
    response=await localFetch('lips','/api/forma-lips/'+route,{
      method:body?'POST':'GET',headers:{'Content-Type':'application/json','X-Forma':'lips'},
      body:body&&JSON.stringify(body),cache:'no-store',signal
    },{interactive:false})
  }catch{
    signal?.throwIfAborted()
    throw Error(body?'与本地服务器失去联系。请检查请求后重试。':offline)
  }
  if(!response.headers.get('Content-Type')?.includes('application/json'))throw Error(offline)
  const result=await response.json()
  if(!response.ok)throw Error(result.error||offline)
  return result
}

export async function lipServiceStatus(signal){
  try{
    const timeout=AbortSignal.timeout(5000)
    const result=await request('status',null,signal?AbortSignal.any([signal,timeout]):timeout)
    return result.available===true?{available:true}:{available:false,message:result.message||offline}
  }catch{return {available:false,message:offline}}
}

// Google has no 2:1 image setting. Rescale the full UV rectangle in both
// directions, without padding or cropping either lip. The outgoing canvas
// contains only the chart pixels and strips source metadata.
async function scaleChart(url,outgoing,signal){
  signal?.throwIfAborted()
  if(typeof url!=='string'||!(outgoing?url.startsWith('data:image/png;base64,'):/^data:image\/(png|jpeg|webp);base64,/.test(url)))throw Error('无效的嘴唇图像。')
  const image=new Image()
  image.src=url
  await image.decode().catch(()=>{throw Error('无法读取嘴唇贴图。')})
  signal?.throwIfAborted()
  const {naturalWidth:w,naturalHeight:h}=image
  if(outgoing?(w!==512||h!==256):(w<512||w>2048||Math.abs(w/h-16/9)>.02))throw Error('嘴唇图集尺寸异常。')
  const canvas=document.createElement('canvas')
  canvas.width=512
  canvas.height=outgoing?288:256
  const g=canvas.getContext('2d')
  g.imageSmoothingQuality='high'
  g.drawImage(image,0,0,canvas.width,canvas.height)
  return canvas.toDataURL('image/png')
}

export async function generateLipHeight(chart,signal){
  const input=await scaleChart(chart,true,signal)
  signal?.throwIfAborted()
  const {image}=await request('height',{requestId:crypto.randomUUID(),chart:input},signal)
  return scaleChart(image,false,signal)
}
