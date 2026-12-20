import {parseScan} from './scan.js'
self.onmessage=async({data:file})=>{
  try{
    const value=await parseScan(new Uint8Array(await file.arrayBuffer()),progress=>self.postMessage({progress}))
    self.postMessage({value},[value.positions.buffer,value.triangles.buffer])
  }catch(e){self.postMessage({error:e.message||'无法读取此扫描模型。'})}
}
