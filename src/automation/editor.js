import {commands,permission,state} from './protocol.js'
import {editRegion} from '../clothing/wardrobe.js'
import {CommandError} from './errors.js'
export {CommandError}
const handlers={
  design:()=>import('./design.js'),
  controls:()=>import('./controls.js'),
  files:()=>import('./files.js'),
  wizard:()=>import('./wizard.js'),
  groom:()=>import('./groom.js'),
  outfit:()=>import('./outfit.js'),
  garmentMaps:()=>import('./garment-maps.js'),
  garmentFit:()=>import('./garment-fit.js'),
  garmentCapture:()=>import('./garment-capture.js'),
  garmentImport:()=>import('./garment-import.js'),
  garmentBake:()=>import('./garment-bake.js'),
  headfit:()=>import('./headfit.js'),
  fit:()=>import('./fit.js')
}
const fitCleanups=new Set()
export function clearPendingFit(ctx){for(const cleanup of fitCleanups)cleanup(ctx)}

function busyReason(ctx,name){
  const dialog=document.querySelector('dialog[open]:not(.hw-root)')
  if(dialog)return dialog.matches?.('.settings-window')?'请求编辑前请先关闭设置。':'请先完成当前打开的对话框。'
  if(name==='humanoit_wizard_poll')return
  if(ctx.loading)return '请等待编辑器加载完成。'
  if(ctx.clothing?.baking&&!['humanoit_garment_bake_status','humanoit_cancel_garment_bake'].includes(name))return '请等待布料烘焙完成。'
  if(ctx.clothing?.hasDraft())return '请先完成服装编辑。'
  if(ctx.hairPreview)return '请先完成发型预览。'
  if(ctx.comparing)return '请先退出对比模式。'
  if(ctx.pending)return '请先完成当前编辑。'
}

export function runEditorCommand(ctx,access,name,input,options={}){
  if(!Object.hasOwn(commands,name))throw new CommandError('未知的编辑器工具。')
  const tool=commands[name],parsed=tool.inputSchema.safeParse(input)
  if(!parsed.success)throw new CommandError('无效的编辑器参数。')
  const reason=busyReason(ctx,name)
  const grant=permission(name,parsed.data)
  if(grant!=='inspect'){
    if(access!=='control')throw new CommandError('仅可检查。请让用户在 设置 → 集成 → AI 助手（MCP）中勾选“允许编辑器控制”，然后关闭设置。')
    if((grant==='capture'||name==='humanoit_head_overview')&&!options.capture)throw new CommandError('请让用户在 MCP 设置中允许视口拍摄。')
    const scan=name==='humanoit_wizard_update'&&parsed.data.event.type==='scan'
    if((grant==='files'||scan)&&!options.files)throw new CommandError('请让用户在 MCP 设置中允许项目文件访问。')
    if(reason)throw new CommandError(reason)
  }
  if(tool.handler){
    const {signal=new AbortController().signal,progress=()=>{}}=options
    const load=handlers[tool.handler]
    const {origin,s,body,model}=ctx
    const brush=name==='humanoit_smooth_face'
    const faceState=()=>JSON.stringify([s.head,parsed.data.point&&s.camera])
    const before=brush&&faceState()
    // Both the tool module and the face picker can load while the editor
    // remains interactive. Never apply an earlier pick to a new surface.
    const guard=()=>{
      signal.throwIfAborted()
      const reason=busyReason(ctx,name)
      if(reason)throw new CommandError(reason)
      if(brush&&(ctx.origin!==origin||ctx.s!==s||ctx.body!==body||ctx.model!==model||faceState()!==before))
        throw new CommandError('角色已更改。请检查面部并重新预览笔刷。')
    }
    return load().then(async module=>{
      guard()
      if(module.cleanup)fitCleanups.add(module.cleanup)
      const result=await module.run(ctx,name,parsed.data,{signal,progress,guard,files:options.files,transfer:options.transfer})
      signal.throwIfAborted()
      return tool.outputSchema.parse(result)
    })
  }
  const {panel,color,garment}=parsed.data
  const hair=()=>ctx.s.engine==='epic'&&['crop','bun','studio'].includes(ctx.s.look.hair)&&ctx.s.look.hairColor||null
  const items=()=>ctx.s.wardrobe?.items??[]
  const target=()=>items().find(item=>item.id===garment)
  switch(name){
    case 'humanoit_open_panel':
      if(panel==='Hair'&&ctx.s.engine!=='epic')throw new CommandError('此角色不支持发型。')
      ctx.switchTab(panel,false,{Body:'Params',Hair:'Hairstyle',Clothing:'Outfit'}[panel])
      if(ctx.tab!==panel)throw new CommandError('无法打开此面板。')
      break
    case 'humanoit_set_hair_color':
      if(!hair())throw new CommandError('更改颜色前请先应用发型。')
      ctx.edit(s=>{s.look.hairColor=color},'commit',{panel:true})
      if(hair()!==color)throw new CommandError('编辑器拒绝了此发色。')
      break
    case 'humanoit_set_garment_color':
      if(!target())throw new CommandError('未知服装。请重新检查当前穿搭。')
      ctx.edit(()=>editRegion(target(),'whole','material','color',color),'commit',{panel:true})
      if(target().regions.whole.material.color.toLowerCase()!==color.toLowerCase())throw new CommandError('编辑器拒绝了此染色。')
      break
  }
  return state.parse({access,panel:ctx.tab,engine:ctx.s.engine,busy:!!reason,hairColor:hair(),
    ...(reason&&{busyReason:reason}),
    ...(access==='control'&&{files:!!options.files,capture:!!options.capture}),
    garments:items().map(item=>({id:item.id,color:item.regions.whole.material.color}))})
}
