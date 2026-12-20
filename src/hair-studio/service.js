import {localFetch} from '../platform/companion.js'

export async function hairRequest(route,body,signal){
  // Polls and later steps in a batch must never prompt for pairing or retry a paid submission.
  const r=await localFetch('hair','/api/forma-hair/'+route,{
    method:body?'POST':'GET',headers:{'Content-Type':'application/json','X-Forma':'hair'},body:body&&JSON.stringify(body),signal
  },{interactive:false})
  const type=r.headers.get('Content-Type')||''
  if(r.ok&&route==='safe-poll'&&type.includes('application/octet-stream')){
    const edge=r.headers.get('X-Hair-Edge')?.trim()
    const buffer=await r.arrayBuffer()
    if(!buffer.byteLength)throw Error('SAFE-Hair 返回了空发型。')
    return {buffer,edge:edge&&Number.isFinite(+edge)?+edge:null}
  }
  if(r.ok&&route==='poll'&&type.includes('model/gltf-binary'))return r.blob()
  if(!type.includes('application/json'))throw Error('请检查本地毛发服务是否正在运行。')
  const result=await r.json()
  if(!r.ok)throw Object.assign(Error(result.error||'毛发请求失败。'),{status:r.status})
  return result
}
