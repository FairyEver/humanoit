// Keep the source arrays attached. Artists can orbit the head while the
// packer reduces the meshes, binds joints and compresses the ZIP.
export async function packageHair(ctx,name,onProgress,signal,{target='mobile',animation='auto'}={}){
  if(!['mobile','portable','console'].includes(target)||!['dynamic','auto','shake'].includes(animation))
    throw Error('请选择游戏目标和动画。')
  const studio=ctx.stage.figure.studio
  const source=studio.view
  const look={assetId:studio.assetId,groom:structuredClone(ctx.s.look.groom),hairColor:ctx.s.look.hairColor}
  const bake=await studio.ensureLocks()
  signal?.throwIfAborted()
  const clip=animation==='shake'?null:await ctx.motion?.gameHairClip?.()
  signal?.throwIfAborted()
  if(!clip&&animation==='dynamic')throw Error('请播放“身体 → 动态”直到完成此发型和服装的烘焙，然后重新导出。')
  if(studio.view!==source||bake!==studio.locks)throw Error('导出过程中毛发发生了变化。请使用新的贴合结果重试。')
  const {out,ids,inner}=source.fibers
  const fibers={out,ids,inner,wispStart:studio.base?.wispStart}
  const fields=clip?(target==='console'?{scalp:studio.scalp.data}:null):
    {scalp:studio.scalp.data,contact:studio.contact.data,colliders:studio.colliders}
  const worker=new Worker(new URL('./package-worker.js',import.meta.url),{type:'module',name:'Game hair export'})
  let abort
  try{
    return await new Promise((resolve,reject)=>{
      abort=()=>reject(signal.reason)
      signal?.addEventListener('abort',abort,{once:true})
      worker.onerror=e=>reject(Error(e.message||'游戏毛发导出器失败'))
      worker.onmessageerror=()=>reject(Error('无法读取游戏毛发包'))
      worker.onmessage=({data})=>{
        if(data.error)reject(Error(data.error))
        else if(data.message)onProgress?.(data.message)
        else if(data.bytes?.length)resolve(data)
        else reject(Error('游戏毛发包为空'))
      }
      worker.postMessage({bake,fibers,look,name,clip,fields,target})
    })
  }finally{
    worker.terminate()
    signal?.removeEventListener('abort',abort)
  }
}
