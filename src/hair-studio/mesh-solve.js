// Each solve owns one cancellable worker. On non-isolated hosts the solver
// runs single-threaded inside that worker, without opening another window.
export async function meshSolve(mesh,params,progress,signal){
  if(signal.aborted)throw Error('Solve cancelled')
  const worker=new Worker(import.meta.env.BASE_URL+'hair-solver/solver-worker.js?v=2',{type:'module'})
  let timer,cancel
  try{
    return await new Promise((resolve,reject)=>{
      const fail=message=>reject(Error(message))
      cancel=()=>fail('Solve cancelled')
      signal.addEventListener('abort',cancel)
      window.addEventListener('pagehide',cancel)
      timer=setTimeout(()=>fail('发型求解超时，请尝试更简单的网格。'),180000)
      worker.onmessage=({data})=>{
        if(data.type==='progress')progress(data.percent)
        if(data.type==='done')resolve(data.groom)
        if(data.type==='error')fail(data.error)
      }
      worker.onmessageerror=()=>fail('无法传输发型网格。')
      worker.onerror=e=>fail(e.message||'无法启动发型求解器，请检查网络连接后重试。')
      const transfers=[mesh.positions.buffer,mesh.indices.buffer]
      if(mesh.triangleUv)transfers.push(mesh.triangleUv.buffer,mesh.baseColorTex.rgba8.buffer)
      worker.postMessage({id:1,mesh,params},transfers)
    })
  }finally{
    clearTimeout(timer)
    signal.removeEventListener('abort',cancel)
    window.removeEventListener('pagehide',cancel)
    worker.terminate()
  }
}
