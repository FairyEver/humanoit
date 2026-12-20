import {lipLibrary} from './library.js'
import {button,component,div,download,info,picker,section,titleRow} from '../app/ui.js'
import {accents} from '../portrait/accents.js'
import {appearanceControls} from '../portrait/complexion.js'

export async function fitPhoto(ctx,fromFront=false){
  const original=ctx.s
  try{
    const {openLipDialog}=await import('./dialog.js')
    if(ctx.s===original&&!document.querySelector('dialog[open]'))openLipDialog(ctx,fromFront)
  }catch(e){ctx.error(e)}
}

export function lipTools(ctx){
  const map=ctx.s.look.lipMap
  const generated=map?.startsWith('lip1:generated:')
  const exportMaps=async()=>{
    try{
      const {exportLipMaps}=await import('./export.js')
      download(await exportLipMaps(ctx.s.look),'Lip surface.zip')
    }catch(e){ctx.error(e)}
  }
  const remove=()=>ctx.edit(s=>{delete s.look.lipMap},'commit',{panel:true})
  return div('stack',
    button('从照片贴合嘴唇',()=>fitPhoto(ctx),'ScanFace','primary fill'),
    map?div('stack',titleRow(generated?'生成的起伏':'照片起伏',
      button('导出贴图',exportMaps,'Download','link'),button('移除',remove,'Trash2','link','恢复内置起伏并保留颜色'))):
      info('在本地贴合人像或嘴部裁剪图。可选择使用 Nano Banana 生成起伏。'),
    lipLibrary(ctx))
}

export function lipMaterialPanel(ctx){
  const visible=s=>{s.look.shade='studio'}
  const colors=['#be826b','#ae6f62','#af565f','#903b48','#9a2342','#932735','#793641','#744a46']
  const controls=[...appearanceControls,...accents.map(c=>({...c,min:0,max:100,step:1}))].filter(c=>c.group==='Lips'&&(c.id!=='lipMapStrength'||ctx.s.look.lipMap))
  return section(ctx,'嘴唇表面',controls.map(c=>c.type==='color'?picker(ctx,c.id,c.label,colors,visible):
    component(ctx,c,s=>s.look,{onSet:visible})),!!ctx.s.look.lipMap)
}
