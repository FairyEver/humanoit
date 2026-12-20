import {solveFace} from './face-solve.js'
self.onmessage=async({data})=>{
  try{
    globalThis.conformRoot=data.base
    const value=await solveFace(data.parts)
    self.postMessage({value},Object.values(value.delta).map(v=>v.buffer))
  }catch(error){self.postMessage({error:error.message||'面部贴合工作线程已停止。'})}
}
