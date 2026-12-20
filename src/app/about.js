import pkg from '../../package.json' with {type:'json'}
import {attr,div,h,span,tool,toggle} from './ui.js'
import {usagePreference,setUsagePreference} from '../platform/web/usage.js'

export function showAbout(){
  const dialog=attr(h('dialog','window about-window'),{'aria-label':'关于 Humanoit'})
  const close=()=>dialog.close()
  const logo=attr(h('img'),{src:'./humanoit.png',width:48,height:48,alt:''})
  const credits=attr(h('a','','许可与鸣谢'),{
    href:'./licenses/index.html',target:'_blank',rel:'noopener'
  })
  dialog.append(
    div('modal-top',h('h2','','关于 Humanoit'),tool('X','关闭对话框',close)),
    div('modal-main',
      div('about-brand',logo,div('',h('strong','','Humanoit 编辑器'),span('','版本 '+pkg.version))),
      h('p','','在浏览器中创建和制作 3D 角色动画。在同一工作区中塑造面部与体形、设计发型与服装，并预览动态效果。'),
      div('about-technology',credits)))
  const usage=import.meta.env.MODE==='web'?usagePreference():null
  if(usage!==null){
    const control=toggle('将此浏览器计入使用统计',usage,enabled=>{
      if(!setUsagePreference(enabled))control.querySelector('input').checked=!enabled
    })
    dialog.querySelector('.modal-main').append(div('about-technology',control,
      h('small','','Humanoit 会在浏览器中保存一个随机 ID，用于统计访问次数、编辑器加载次数和活跃天数。不会发送任何项目数据或输入内容。关闭后将移除该 ID 并停止后续统计。')))
  }
  dialog.onclose=()=>dialog.remove()
  dialog.onclick=e=>{
    if(e.target!==dialog)return
    const r=dialog.getBoundingClientRect()
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close()
  }
  document.body.append(dialog)
  dialog.showModal()
}
