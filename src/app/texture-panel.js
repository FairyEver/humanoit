import {channels,tiles,textureSlots,bitmap} from '../studio/overrides.js'
import {chestKeys,fabricKeys} from '../skin/texture-layers.js'
import {saveAsset} from './storage.js'
import {materialNav,materialPanel} from './material-panel.js'
import {inheritSource} from '../studio/material-slots.js'
import {attr,button,div,info,readFile,section,span,toggle,component,tool} from './ui.js'
import './texture-panel.css'

const label={BaseColor:'基础色',Roughness:'粗糙度',Normal:'法线',Cavity:'腔隙',Occlusion:'遮蔽',Mask:'遮罩'}
const tileName=tile=>tile==='BodyUnderwear'?'身体服装':tile==='ChestUnderwear'?'胸部服装':tile==='Face'?'面部':tile==='Body'?'身体':tile==='Chest'?'胸部':tile
const present=s=>{s.look.shade='studio';s.look.textureOverrides=true}
async function changeMap(ctx,slot,clear=false){
  const file=clear?null:await readFile('.png,.jpg,.jpeg,.webp')
  if(!file&&!clear)return
  return ctx.task('正在准备贴图…',async()=>{
    const state=ctx.snapshot()
    if(clear){
      for(const key of slot?[slot]:textureSlots)delete state.attachments[key]
      if(!textureSlots.some(id=>state.attachments[id]))state.look.textureOverrides=false
    }else{
      const raw=new Uint8Array(await file.arrayBuffer())
      const image=await bitmap(raw)
      const dimensions={width:image.width,height:image.height}
      image.close()
      state.attachments[slot]=await saveAsset(raw,file.name,dimensions)
      present(state)
    }
    await ctx.replace(state,{id:ctx.saveId,keep:true,fit:false})
    ctx.notify(file?'已应用 '+file.name:'已移除贴图覆盖')
  })
}
function field(ctx,tile,key){
  const slot='map'+tile+key,item=ctx.s.attachments[slot]
  const title=tileName(tile)+' '+(label[key]||key)
  const pick=attr(button(item?.name||'选择图片',()=>changeMap(ctx,slot),item?'Image':'Upload','texture-load'),{'aria-label':'选择'+title})
  if(item)pick.title=item.name+' · '+item.width+' × '+item.height
  return div('texture-row',span('',label[key]||key),pick,item&&tool('X','移除'+title,()=>changeMap(ctx,slot,true)))
}
export function texturePanel(ctx){
  const box=div('param-body texture-panel')
  if(ctx.body.head){
    box.append(materialNav(ctx))
    if(ctx.materialPage){box.append(materialPanel(ctx));return box}
    if(!inheritSource(ctx.s.look))box.append(div('pad',info('材质覆盖已启用。请在“材质槽”中启用继承以预览这些贴图。')))
  }
  const count=textureSlots.filter(slot=>ctx.s.attachments[slot]).length
  const check=(key,title)=>toggle(title,ctx.s.look[key]===true,on=>ctx.edit(s=>{
    if(on&&key==='textureOverrides')present(s)
    s.look[key]=on
  },'commit',{panel:true}))
  const intro=div('pad stack',check('textureOverrides','启用贴图覆盖'),
    check('textureDirectX','DirectX 法线贴图'),
    info('使用原始 UV 图块。颜色贴图使用 sRGB。法线和灰度贴图使用线性数据。支持 PNG、JPEG 和 WebP。'))
  if(count)intro.append(button('清除 '+count+' 个贴图',()=>changeMap(ctx,null,true),'Trash2','link'))
  if(ctx.body.head)intro.append(toggle('显示牙齿',ctx.textureTeeth===true,on=>{
    ctx.textureTeeth=on
    ctx.refreshDental()
    ctx.focus(on?'mouth':'head')
  }))
  box.append(intro)
  for(const [i,tile] of tiles.entries()){
    const id='map'+tile+'Strength'
    const rows=channels.map(k=>field(ctx,tile,k))
    rows.push(component(ctx,{id,label:'强度',min:0,max:100,unit:'%',default:100,step:1},s=>s.look))
    box.append(section(ctx,tileName(tile)+' · '+(1001+i),rows,true))
  }
  if(ctx.body.head)box.append(
    section(ctx,'胸部 · 1001',chestKeys.map(k=>field(ctx,'Chest',k))),
    section(ctx,'贴身套装',[
      info('身体遮罩控制贴合面板内的新面料饰面。'),
      span('line-label','身体 · 1002'),...fabricKeys.map(k=>field(ctx,'BodyUnderwear',k)),
      span('line-label','胸部 · 1001'),...fabricKeys.slice(0,2).map(k=>field(ctx,'ChestUnderwear',k))
    ])
  )
  box.append(div('pad stack',button('导出材质贴图',()=>ctx.task('正在烘焙贴图…',async()=>{
    const {exportAsset}=await import('./export.js')
    await exportAsset(ctx,'maps')
  }),'Download','secondary fill'),info('导出包含一体化服装并使用 OpenGL 法线。贴图在项目中仍可编辑。')))
  return box
}
