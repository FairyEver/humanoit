// NixieFX ProjectSupportActions and CoffeeSupport, using Humanoit's native dialogs.
import {attr,button,div,h,icon,span} from '../ui.js'
import {projectModal} from './project-dialogs.js'
import './coffee.css'

export function coffeeButton(){
  return attr(button('请我们喝杯咖啡',openCoffee,'Coffee','pg-app-btn pg-coffee-btn','买杯咖啡支持 Humanoit'),
    {'aria-label':'请我们喝杯咖啡','aria-haspopup':'dialog'})
}

function dialogFor(title,ic){
  const dialog=projectModal(title,ic)
  dialog.classList.add('pg-coffee-modal')
  dialog.closedBy='any'
  return dialog
}

export function thankForCoffee(){
  const dialog=dialogFor('谢谢','Heart')
  const thanks=div('pg-coffee-thanks',icon('Coffee'),h('strong','','非常感谢你的这杯咖啡。'),
    span('','Humanoit 始终免费——你让下一次更新写起来轻松了一点。'))
  dialog.append(div('pg-coffee-body',thanks),
    div('pg-dialog-foot',button('返回工作',()=>dialog.close(),'','pg-btn primary')))
  dialog.showModal()
}

async function api(path,signal,tier){
  const response=await fetch('/coffee/'+path,{signal,mode:'same-origin',redirect:'error',credentials:'omit',
    ...(tier?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({tier})}:{})})
  const data=await response.json().catch(()=>null)
  if(!response.ok||!data?.ok)throw Error(data?.error||'捐赠服务暂不可用。')
  return data
}

function openCoffee(){
  const dialog=dialogFor('请我们喝杯咖啡','Coffee')
  const controller=new AbortController()
  const {signal}=controller
  const close=()=>dialog.close()
  const error=attr(div('pg-coffee-error'),{role:'alert'})
  const options=attr(div('pg-coffee-loading',icon('LoaderCircle'),span('','正在与 Stripe 确认…')),{'aria-live':'polite'})
  const submit=button('前往 Stripe 继续',checkout,'ExternalLink','pg-btn primary pg-coffee-submit')
  submit.disabled=true
  let selected,tab
  dialog.append(div('pg-coffee-body',
    h('p','pg-coffee-intro','Humanoit 免费，而且会一直免费。如果它让你的工作更轻松，请喝杯咖啡是很好的表达方式——不会解锁任何功能，也不会有任何变化，只是让我们有个更美好的早晨。'),
    options,error,
    div('pg-coffee-secure',icon('Lock'),span('','支付在 Stripe 自己的结账页面完成，银行卡信息不会传送到 Humanoit。'))),
    div('pg-dialog-foot',button('稍后再说',close,'','pg-btn'),submit))
  dialog.addEventListener('close',()=>{
    controller.abort()
    tab?.close()
  })
  dialog.showModal()

  api('config',signal).then(({enabled,tiers})=>{
    if(!dialog.open)return
    if(!enabled){
      options.className='pg-coffee-note'
      options.textContent='捐赠功能尚未开启——服务器上仍缺少 Stripe 密钥。你这边无需操作。'
      return
    }
    if(!tiers?.length)throw Error('捐赠服务暂不可用。')
    const group=attr(div('pg-coffee-tiers'),{role:'radiogroup','aria-label':'咖啡档位'})
    const check=span('pg-coffee-tier-check',icon('Check'))
    function select(index){
      selected=tiers[index].id
      for(const [i,item] of items.entries()){
        item.classList.toggle('active',i===index)
        item.setAttribute('aria-checked',String(i===index))
        item.tabIndex=i===index?0:-1
      }
      items[index].append(check)
    }
    const items=tiers.map((tier,i)=>{
      const item=attr(button('',()=>select(i),'','pg-coffee-tier'),{role:'radio'})
      item.append(span('pg-coffee-tier-amount',tier.display),span('pg-coffee-tier-label',tier.label),
        span('pg-coffee-tier-note',tier.note))
      item.onkeydown=event=>{
        const step={ArrowLeft:-1,ArrowRight:1,ArrowUp:-1,ArrowDown:1}[event.key]
        if(!step)return
        event.preventDefault()
        const next=(i+step+items.length)%items.length
        select(next)
        items[next].focus()
      }
      return item
    })
    group.append(...items)
    select(Math.floor(tiers.length/2))
    const custom=attr(h('a','pg-coffee-custom','自定义金额捐赠',icon('ExternalLink')),
      {href:'/donate',target:'_blank',rel:'noopener'})
    options.replaceWith(group,custom)
    submit.disabled=false
  }).catch(e=>{
    options.remove()
    error.textContent=e.message
  })

  async function checkout(){
    if(!selected||submit.disabled)return
    // Open synchronously during the click, before awaiting Stripe. Keep the
    // user's project in this tab, inaccessible to the payment page.
    tab=window.open('about:blank','_blank')
    if(!tab){
      error.textContent='你的浏览器阻止了 Stripe 标签页。请允许弹出窗口后重试。'
      return
    }
    tab.opener=null
    const choices=dialog.querySelectorAll('.pg-coffee-tier')
    submit.disabled=true
    submit.setAttribute('aria-busy','true')
    choices.forEach(item=>item.disabled=true)
    error.textContent=''
    submit.replaceChildren(icon('LoaderCircle'),span('','正在打开 Stripe…'))
    try{
      const {url}=await api('checkout',signal,selected)
      if(!dialog.open)return
      if(tab.closed||!url?.startsWith('https://checkout.stripe.com/'))throw Error('Stripe 无法启动结账。')
      tab.location.replace(url)
      tab=null
      close()
    }catch(e){
      tab?.close()
      tab=null
      if(!dialog.open)return
      choices.forEach(item=>item.disabled=false)
      submit.disabled=false
      submit.removeAttribute('aria-busy')
      submit.replaceChildren(icon('ExternalLink'),span('','前往 Stripe 继续'))
      error.textContent=e.message
    }
  }
}
