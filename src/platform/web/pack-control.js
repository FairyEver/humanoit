// Call only while holding the workspace lock. An update may be waiting on
// the very tab opening the editor. sw.ready can still refer to the previous
// catalog, and both versions use the same script URL.
export async function controlPack(){
  let sw,registration
  try{sw=navigator.serviceWorker}catch{return null}
  if(!sw)return null
  const worker=new URL('/pack-worker.js',location.origin)
  if(sw.controller&&sw.controller.scriptURL!==worker.href)
    throw Error('意外的 Service Worker。请使用专用的编辑器源。')
  try{
    registration=await sw.register(worker,{type:'module',updateViaCache:'none'})
  }catch(error){
    // An embedded browser can expose the API but deny registration.
    // Never continue with an old controller if its update failed.
    if(sw.controller)throw error
    return null
  }
  if(!registration){
    if(sw.controller)throw Error('无法更新本地文件服务。请重新加载后重试。')
    return null
  }
  // Registering the same URL may return the current registration before
  // its background update check starts. Wait for the check explicitly.
  if(!registration.installing&&!registration.waiting)await registration.update()
  const target=registration.installing??registration.waiting??registration.active
  if(target?.scriptURL!==worker.href)throw Error('意外的 Service Worker。请使用专用的编辑器源。')
  await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>finish(Error('浏览器无法启动本地文件服务。请重新加载后重试。')),12000)
    function finish(error){
      clearTimeout(timer)
      target.removeEventListener('statechange',check)
      sw.removeEventListener('controllerchange',check)
      if(error)reject(error)
      else resolve()
    }
    function check(){
      if(target.state==='redundant')return finish(Error('本地文件服务已更改。请重新加载后重试。'))
      if(target.state==='installed')target.postMessage('humanoit-activate-pack')
      if(target.state==='activated'&&sw.controller===target)finish()
    }
    target.addEventListener('statechange',check)
    sw.addEventListener('controllerchange',check)
    check()
  })
  return sw
}
