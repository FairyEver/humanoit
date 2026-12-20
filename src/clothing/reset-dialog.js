import {attr,button,div,icon,info,span} from '../app/ui.js'

export function confirmResetTests(ctx){
  const {s:project,tab,sub,stage}=ctx
  const wardrobe=project.wardrobe
  if(!wardrobe?.items.length||ctx.loading||ctx.pending)return Promise.resolve(false)
  const selected=wardrobe.selected,items=wardrobe.items.slice()
  const {dialog,main,close}=ctx.modal('重置所有测试？',{cls:'pg-project-modal'})
  const title=dialog.querySelector('h2')
  title.classList.add('pg-modal-title')
  title.prepend(span('pg-modal-title-icon danger',icon('TriangleAlert',16)))
  const message=info('这将放弃所有未烘焙的破损与修补，释放测试固定点，并重置整套穿搭的临时垂坠。已烘焙的破损与垂坠会保留。')
  message.id='reset-tests-message'
  attr(dialog,{'aria-describedby':message.id})
  const cancel=button('取消',close,'','secondary')
  const reset=button('重置所有测试',()=>dialog.close('reset'),'RotateCcw','primary danger')
  main.append(message,div('modal-bottom',cancel,reset))
  cancel.focus()

  // Escape, the backdrop and the close button leave the return value empty.
  // An approval applies only to the outfit that was open when we asked.
  return new Promise(resolve=>dialog.addEventListener('close',()=>{
    resolve(dialog.returnValue==='reset'&&!ctx.loading&&!ctx.pending&&ctx.s===project&&ctx.stage===stage&&
      ctx.tab===tab&&ctx.sub===sub&&project.wardrobe===wardrobe&&wardrobe.selected===selected&&
      items.length===wardrobe.items.length&&items.every((item,i)=>item===wardrobe.items[i]))
  },{once:true}))
}
