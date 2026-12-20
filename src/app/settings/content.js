import {contentItems,libraryItems} from '../../../services/content-catalog.mjs'
import {localFacePackages} from '../../content/character-library.js'
import {accessorySettings} from './accessories.js'
import {loadAccessories} from '../../content/accessory-library.js'
import {starter} from '../../content/starter.js'
import {currentCompanion} from '../../platform/companion.js'
import {libraryStatus,librarySupport,markLibrarySeen} from '../../platform/content.js'
import {packageSize,terms,transferPackage} from '../package-install.js'
import {attr,button,div,h,info,span} from '../ui.js'

function updateGuide(signal){
  const body=div(''),guide=h('details','content-package',h('summary','','如何更新伴侣服务'),
    info('请先保存工作。在运行伴侣服务的终端中按 Ctrl+C，运行下方的当前安装程序，然后重新打开“扩展包”。已下载的文件会保留在这台电脑上。'),body)
  guide.hidden=true
  guide.ontoggle=async()=>{
    if(!guide.open||body.childNodes.length)return
    body.append(info('正在检查安装程序…'))
    try{
      const [{commandPanel},{install}]=await Promise.all([
        import('../companion-dialog.js'),currentCompanion().installer()
      ])
      if(!signal.aborted)body.replaceChildren(commandPanel(install,{update:true}))
    }catch{body.replaceChildren(info('无法加载安装程序。请重新加载编辑器后重试。'))}
  }
  return guide
}

function downloadRow(item,signal,folder){
  const status=attr(span('hint','未检查'),{role:'status'})
  const action=button('下载',install,'Download','secondary')
  action.hidden=true
  const element=div('content-package',
    div('library-heading',span('',item.title+' · v'+item.version),status),
    info(item.use),div('library-action',span('hint',packageSize(item.bytes),' · ',terms(item)),action))
  if(item.kind==='feet')element.append(h('details','',h('summary','','本地导入'),
    info('请使用已授权的副本在 Humanoit 源码目录中运行以下命令，然后重新打开工作区。'),
    h('code','','node scripts/packages.mjs import-'+item.id+' "/path/to/'+(item.id==='footsie2'?'runtime':'fit')+'"')))
  let generation=0
  async function install(){
    action.disabled=true
    const attempt=++generation
    try{
      status.textContent='正在下载…'
      await transferPackage(item,item.route,signal,(bytes=0)=>{
        if(attempt===generation)status.textContent=bytes===item.bytes?'正在校验…':Math.floor(bytes*100/item.bytes)+'%'
      })
      await check()
    }catch(error){
      if(attempt===generation&&!signal.aborted)status.textContent=error.message
    }finally{action.disabled=false}
  }
  async function check(data){
    const attempt=++generation
    action.hidden=true
    status.className='hint'
    try{
      if(folder){
        const found=data?.groups?.[item.id]?.missing.length===0
        if(found&&item.kind==='accessories')await loadAccessories(item,signal)
        status.textContent=found?'文件夹中已找到':'文件夹中缺失'
        return
      }
      const state=await libraryStatus(item,signal)
      if(state==='installed'&&item.kind==='accessories')await loadAccessories(item,signal)
      if(signal.aborted||generation!==attempt)return
      status.textContent={installed:'已验证',missing:item.distributable?'可选':'仅支持本地导入',upgrade:'更新伴侣服务',offline:'连接伴侣服务'}[state]
      if(state==='installed')status.className='package-ready'
      action.hidden=!item.distributable||state!=='missing'
    }catch(error){
      if(attempt===generation&&!signal.aborted)status.textContent=error.message
    }
  }
  return {element,check}
}

export function contentLibrary(signal,folder){
  const contents=h('details','content-package',
    h('summary','',starter.title+' · v'+starter.revision,span('package-ready','已内置')),
    info('体形 · '+starter.bodies.map(b=>b.name).join(', ')),
    info('面部 · '+starter.faces.map(f=>f.label).join(', ')),
    info('手部 · '+starter.hands.map(f=>f.name).join(', ')),
    info('足部 · '+starter.feet.map(f=>f.name+(f.packages?'（本地）':'')).join(', ')),
    info('服装 · '+starter.garments.map(g=>g.name).join(', ')))
  const rows=[...libraryItems,...localFacePackages,...contentItems.filter(item=>item.kind==='feet')].map(item=>downloadRow(item,signal,folder))
  const guide=updateGuide(signal)
  const element=div('content-library',h('h3','package-section','Humanoit 内容库'),
    contents,rows.map(row=>row.element),guide,accessorySettings(signal))
  async function load(data){
    guide.hidden=folder||!currentCompanion()?.connected||!!currentCompanion().services.packages?.updates&&librarySupport()!=='upgrade'
    if(!folder&&element.isConnected&&!element.closest('[hidden]'))markLibrarySeen()
    await Promise.all(rows.map(row=>row.check(data)))
  }
  return {element,load}
}
