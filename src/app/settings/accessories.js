import {includedAccessories} from '../../clothing/definitions.js'
import {maxAccessoryBytes,parseAccessories} from '../../content/accessories.js'
import {browserAccessories} from '../../content/accessory-library.js'
import {attr,button,div,download,info,readFile,span} from '../ui.js'

export function accessorySettings(signal){
  const library=browserAccessories()
  const list=div(''),status=attr(info(''),{role:'status'})
  const note=info('本地扩展包仅保存在此浏览器中，更改会立即生效。已穿着的部件和已保存的项目会保留各自的副本。')
  function change(action){
    try{
      status.textContent=action()
      refresh()
      window.dispatchEvent(new Event('humanoit-accessories-changed'))
    }catch(error){status.textContent=error.message}
  }
  const install=button('导入扩展包',async()=>{
    const file=await readFile('.json')
    if(!file||signal.aborted)return
    try{
      if(file.size>maxAccessoryBytes)throw Error('请选择不超过 128 KB 的配饰扩展包。')
      const pack=parseAccessories(await file.text())
      if(signal.aborted)return
      const old=library.list().find(row=>row.id===pack.id)?.pack
      if(old&&old.version<pack.version&&!confirm('要将 '+old.title+' v'+old.version+' 更新为 '+pack.title+' v'+pack.version+' 吗？'))return
      change(()=>{
        library.install(pack)
        return pack.title+' v'+pack.version+' 已安装。请打开“服装 → 库”查看。'
      })
    }catch(error){status.textContent=error.message}
  },'Upload','secondary small')
  function row({id,pack,error},bundled=false){
    const enabled=!bundled||library.included()
    const label=bundled?(enabled?'已内置':'已隐藏'):'本地'
    const toggle=button(bundled?(enabled?'隐藏':'显示'):'移除',()=>{
      if(!bundled&&!confirm('要从当前浏览器中移除 '+(pack?.title||id)+' 吗？已保存的项目会保留其副本。'))return
      change(()=>{
        if(bundled)library.showIncluded(!enabled)
        else library.remove(id)
        return bundled?'服装库已更新。':'扩展包已移除。'
      })
    },'','secondary small')
    const save=pack&&button('导出',()=>download(JSON.stringify(pack),pack.id+'.accessories.json','application/json'),'FileDown','secondary small')
    return div('content-package',
      div('library-heading',span('',pack?pack.title+' · v'+pack.version:id||'本地库'),span(enabled?'package-ready':'hint',label)),
      info(pack?pack.designs.map(d=>d.name).join(', '):error),
      div('library-action',span('hint',id||''),div('split',save,id&&toggle)))
  }
  function refresh(){
    list.replaceChildren(row({id:includedAccessories.id,pack:includedAccessories},true),...library.list().map(entry=>row(entry)))
  }
  refresh()
  return div('accessory-packages',div('library-heading',span('','配饰扩展包'),install),note,status,list)
}
