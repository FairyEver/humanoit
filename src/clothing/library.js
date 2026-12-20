import {attr,button,div,h,info,span,titleRow,tool} from '../app/ui.js'
import {nightLooks} from '../content/night.js'
import {makeLook} from './atelier.js'
import {thumbnail} from '../app/photo.js'
import {listOutfits,removeOutfit,saveOutfit} from '../app/storage.js'
import {changeTop,outfitName,wearOutfit} from './outfits.js'

async function remember(ctx){
  const {wardrobe,hairHistoryId,look}=ctx.s
  if(!hairHistoryId||!outfitName(wardrobe)||look.clothing===false)return
  try{
    const thumb=ctx.clothing.committed(()=>thumbnail(ctx))
    await saveOutfit(wardrobe,thumb,hairHistoryId)
  }catch{ctx.notify('无法更新最近穿搭。',true)}
}
export function switchTop(ctx,id){
  remember(ctx)
  ctx.edit(s=>{
    changeTop(s.wardrobe,id)
    s.look.clothing=true
    s.look.shade='studio'
    ctx.clothing.showOutfit()
  },'commit',{panel:true})
}

function card(label,thumb,apply,action='穿上'){
  const image=attr(h('img'),{src:thumb,alt:''})
  const pick=attr(button('',apply,'','outfit-card',label),{'aria-label':action+' · '+label})
  pick.append(image,span('',label))
  return pick
}
function applyOutfit(ctx,data){
  const ui=ctx.clothing
  if(!ui.confirmReplace())return
  remember(ctx)
  let restoreTests,next
  ctx.edit(s=>{
    wearOutfit(s,data)
    // A recent look may reuse the same garment IDs. Drop the old test
    // only after the replacement has passed validation.
    next=s.wardrobe
    restoreTests=ui.clearTests()
    ui.showOutfit()
  },'commit',{panel:true})
  if(restoreTests&&next!==ctx.s.wardrobe){
    restoreTests()
    ctx.draw(false,false,true)
    ctx.repaint()
  }
}
const lookNames={1:'石楠灰',2:'梅子',3:'水洗',4:'斜裁',6:'巡演',7:'午夜'}
const lookLabel=look=>/[一-鿿]/.test(look.name??'')?look.name:lookNames[look.ref]??look.name
export function featuredLooks(ctx){
  const looks=nightLooks.map(look=>{
    let next
    const recipe=()=>next??=makeLook(look,ctx.runtime.root)
    const pick=card(lookLabel(look),'./thumbs/garments/look-'+look.ref+'.webp',()=>applyOutfit(ctx,recipe()))
    return ctx.clothing.prepareCard(pick,recipe)
  })
  return div('stack',titleRow('夜间精选',span('hint',looks.length+' 套穿搭')),
    div('featured-looks',looks),info('穿上穿搭将替换所有服装图层。'))
}
export function outfitLibrary(ctx){
  const ui=ctx.clothing,scope=ctx.s.hairHistoryId
  const current=ctx.s.wardrobe
  const recent=div('outfit-grid'),saved=div('outfit-grid')
  const history=div('stack',titleRow('最近穿搭',span('hint','本项目')),recent)
  history.hidden=true
  function tile(row,project){
    const box=div('outfit-tile',card(row.name,row.thumb,()=>applyOutfit(ctx,row.data)))
    const remove=tool('Trash2','从'+(project?'最近穿搭':'服装库')+'中移除 '+row.name,async()=>{
      if(!window.confirm('从'+(project?'最近穿搭':'服装库')+'移除“'+row.name+'”？已保存的项目会保留其副本。'))return
      try{
        await removeOutfit(row,project?scope:null)
        box.remove()
        history.hidden=!recent.childElementCount
      }catch(e){ctx.error(e)}
    },'outfit-remove')
    box.append(remove)
    return box
  }
  const save=button('保存穿搭到服装库',()=>{
    const {main,close}=ctx.modal('保存穿搭到服装库')
    const name=attr(h('input','hair-name'),{'aria-label':'穿搭名称',maxlength:64})
    name.value=outfitName(current)
    const submit=button('保存穿搭',async()=>{
      if(!name.value.trim())return name.focus()
      submit.disabled=true
      try{
        const thumb=ui.committed(()=>thumbnail(ctx))
        const row=await saveOutfit(current,thumb,null,name.value)
        close()
        if(saved.isConnected)saved.prepend(tile(row,false))
        ctx.notify('已保存“'+row.name+'”，在此浏览器中对所有项目可用。')
      }catch(e){ctx.error(e)}
      finally{submit.disabled=false}
    },'Save','primary')
    name.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();submit.click()}}
    const note='包含隐藏的备选方案、材质、已烘焙的垂坠与破损。'+
      (ui.hasDraft()?' 未烘焙的破损测试仅保留在编辑器中。':'')
    main.append(name,info(note),div('modal-bottom',button('取消',close,'','secondary'),submit))
    name.select()
  },'Save','secondary fill')
  save.disabled=!outfitName(current)||ctx.s.look.clothing===false
  listOutfits().then(rows=>{
    if(saved.isConnected)saved.prepend(...rows.map(row=>tile(row,false)))
  }).catch(e=>ctx.error(e))
  if(scope)listOutfits(scope).then(rows=>{
    if(!recent.isConnected||!rows.length)return
    recent.append(...rows.map(row=>tile(row,true)))
    history.hidden=false
  }).catch(e=>ctx.error(e))
  return div('stack outfit-library',titleRow('已保存穿搭',span('hint','所有项目')),save,
    info('选择穿搭将替换当前所有图层。'),saved,history)
}
