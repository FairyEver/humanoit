import {contentLibrary} from './content.js'
import {libraryRoute} from '../../../services/content-catalog.mjs'
import {groups,models} from '../../../services/package-catalog.mjs'
import {packageStatus,nativePack} from '../../platform/packages.js'
import {web} from '../../platform/host.js'
import {currentCompanion} from '../../platform/companion.js'
import {hairSetup} from '../../hair-studio/setup.js'
import {attr,button,div,h,info,span} from '../ui.js'

export function packagesPage(){
  const lifetime=new AbortController(),{signal}=lifetime
  const status=attr(info(''),{role:'status'})
  const hair=hairSetup(signal)
  const list=h('ul','package-inventory')
  const referenceOnly=web&&!nativePack()
  const library=contentLibrary(signal,referenceOnly)
  const prepare=button(referenceOnly?'设置参考照片':'设置编辑器文件',async()=>{
    prepare.disabled=true
    try{
      const {characterSetup}=await import('../character-setup.js')
      const result=await characterSetup({referenceOnly})
      await load()
      if(result?.installed&&result.ready)status.textContent='请保存并重新打开此工作区以使用新文件。'
    }catch(error){status.textContent=error.message}
    finally{prepare.disabled=false}
  },'Download','secondary')
  const content=div('package-list',
    div('setting-row',info(referenceOnly?'角色文件来自你选择的文件夹。请使用伴侣服务重新打开以下载这些文件。':
      '在这台电脑上一起下载缺失的文件。'),prepare),
    status,library.element,h('h3','package-section','外部扩展包'),list,h('h3','package-section','人像发型'),hair.card,
    web&&!currentCompanion()?.connected?info('连接伴侣服务以检查安装状态。'):null,
    h('h3','package-section','本地任务'),
    info('语音功能需要已授权的语音模型和映射。布料使用单独的 NeDO 设置。'+
      (web?'请在伴侣服务设置中测试。':'请参阅 docs/companion.md 中的伴侣服务指南。')),
    h('a','','许可与致谢'))
  attr(content.lastChild,{href:'./licenses/index.html',target:'_blank',rel:'noopener'})
  const row=(title,ready,absent='缺失')=>h('li','',span('',title),
    span(ready?'package-ready':'hint',ready?'已安装':ready===false?absent:'未检查'))
  async function load(){
    if(signal.aborted)return
    try{
      status.textContent=''
      const data=await packageStatus(signal)
      if(signal.aborted)return
      await library.load(data)
      list.replaceChildren(...Object.entries(groups).filter(([,item])=>item.route!==libraryRoute).map(([id,item])=>{
        const record=data?.groups[id]
        // Decorative thumbnails aren't needed for a functioning installation.
        const missing=record?.missing.filter(key=>!key.startsWith('Runtime/thumbs/'))
        if(id==='textiles'&&missing?.length)
          return h('li','',h('details','',h('summary','',item.title+' · 可选'),
            info(item.use+' 请将九张已验证的 PNG 图片放入私有扩展包下的 Addons/textiles 目录。缺少这些图片时服装也可正常使用。')))
        return row(item.title,missing&&missing.length===0,['skin','athletic','momentum','stockings'].includes(id)?'可选':'缺失')
      }),...Object.entries(models).map(([id,item])=>row(item.title,data?.installed?.includes(id))))
      if(!web||currentCompanion()?.connected){
        if(web&&!currentCompanion().enabled('hair'))await currentCompanion().checkNative(signal,['hair'])
        await hair.load()
      }
    }catch(e){if(!signal.aborted)status.textContent=e.message}
  }
  if(web)window.addEventListener('humanoit-companion-disconnected',()=>{if(content.isConnected&&!content.closest('[hidden]'))load()},{signal})
  return {id:'packages',title:'扩展包',scope:'此电脑',fields:[],content,load,dispose:()=>lifetime.abort(),
    aliases:'install local assets models MetaHuman hair SAFE-Hair face pose MediaPipe stockings skin momentum clothing footsie feet standing anatomy textiles jewelry accessories rings anklets'}
}
