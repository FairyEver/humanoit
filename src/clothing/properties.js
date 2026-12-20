import {propertyReadout} from '../app/inspector.js'
import {div,toggle} from '../app/ui.js'
import {surfaceFamily} from './definitions.js'
import {fabrics} from './wardrobe.js'

export function garmentProperties(ctx,id,region){
  const garment=()=>ctx.s.wardrobe?.items.find(item=>item.id===id)
  const patch=()=>garment().regions[region]
  return {
    key:'garment:'+id+':'+region,title:'服装',icon:'Shirt',
    valid:()=>!!garment()?.regions[region],
    render(watch){
      const visible=toggle('可见',false,on=>ctx.edit(s=>{
        const item=s.wardrobe.items.find(item=>item.id===id)
        item.visible=on
        if(on){s.look.clothing=true;s.look.shade='studio'}
      },'commit',{panel:ctx.tab==='Clothing'}))
      const input=visible.querySelector('input')
      watch(()=>input.checked=garment().visible!==false)
      return div('pad stack',propertyReadout(watch,'名称',()=>garment().name),
        propertyReadout(watch,'区域',()=>patch().name),
        surfaceFamily(garment())!=='jewelry'&&propertyReadout(watch,'面料',()=>patch().zfab?.name||fabrics[patch().fabric]?.name||patch().fabric),
        propertyReadout(watch,'颜色',()=>patch().material.color),visible)
    }
  }
}
