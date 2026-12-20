import {attr,button,div,h,icon,span} from './ui.js'

// The same instructions stay available inside a modal and above an open
// workspace. The browser owns its prompt and site controls.
export function accessNotice(access,signal){
  const title=h('h3')
  const hint=h('p')
  const controls=attr(span('access-controls',icon('SlidersHorizontal')),{'role':'img','aria-label':'站点控制'})
  const steps=h('ol','access-steps',
    h('li','','在地址栏中点击 ',h('strong','',location.hostname),' 旁边的 ',controls,'。'),
    h('li','','开启 ',h('strong','','设备上的应用'),'。如果没有看到该选项，请打开 ',h('strong','','网站设置'),
      '，并将其设为 ',h('strong','','允许'),'。'))
  const action=button('请求访问权限',request,'','primary')
  const message=attr(div('access-message',title,hint),{role:'status','aria-atomic':'true'})
  const notice=div('companion-access',div('access-heading',icon('TriangleAlert'),message),steps,action)
  let busy=false,tried=false
  function render(){
    notice.hidden=!access.needed
    if(notice.hidden)return
    title.textContent=access.denied?'对伴侣服务的访问已被阻止':'允许访问伴侣服务'
    hint.textContent=access.denied?
      (tried?'访问仍被阻止。请检查此网站的权限。':'允许此网站访问你电脑上的应用。'):
      busy?'请在地址栏附近的提示中选择“允许”。':
      tried?'没有出现提示？请按以下步骤操作。':
      'Humanoit 需要获得访问此电脑上伴侣服务的权限。浏览器询问时请选择“允许”。'
    notice.classList.toggle('can-request',!access.denied&&!tried)
    action.disabled=busy
    action.lastElementChild.textContent=busy?'正在等待…':access.denied?'重新检查':tried?'重试':'请求访问权限'
  }
  async function request(){
    busy=true
    render()
    const denied=access.denied
    await access.request(signal)
    if(signal.aborted)return
    busy=false
    tried=denied===access.denied
    render()
  }
  access.watch(()=>{
    tried=false
    render()
  },signal)
  render()
  return notice
}
