import {fillPipeline,fillPipelines,pipelineValues,previewMode,selectFillPipeline,selectPreviewMode,setPipelineValues} from '../studio/preview-pipelines.js'
import {CommandError} from './errors.js'

export function readPreview(ctx){
  const {look}=ctx.s
  return {
    mode:previewMode(look).id,renderStyle:fillPipeline(look).id,
    animeFace:look.animeFace===true,animeFaceAvailable:!!ctx.body.head,
    animeFaceActive:!!ctx.stage.figure.animeFaceActive,
    settings:Object.fromEntries(fillPipelines.map(p=>[p.id,pipelineValues(p,look)]))
  }
}

export function setPreview(ctx,{mode,renderStyle,animeFace,settings={},expected}){
  const before=readPreview(ctx)
  if(expected&&(
    ['mode','renderStyle','animeFace','animeFaceAvailable','animeFaceActive'].some(k=>expected[k]!==before[k])||
    fillPipelines.some(p=>p.fields.some(f=>expected.settings[p.id][f.id]!==before.settings[p.id][f.id]))
  ))
    throw new CommandError('预览已更改。编辑前请重新读取 humanoit_get_preview。')
  const pipeline=fillPipelines.find(p=>p.id===renderStyle)
  const face=animeFace??before.animeFace
  if(animeFace!==undefined&&(renderStyle!=='anime'||!before.animeFaceAvailable))
    throw new CommandError('动漫面部绑定需要动漫填充和支持的头部。')
  const values=before.settings[renderStyle]
  for(const [id,value] of Object.entries(settings)){
    const field=pipeline.fields.find(f=>f.id===id)
    if(!field)throw new CommandError('未知的 '+pipeline.label+' 设置：'+id)
    if(field.requiresAnimeFace&&!(face&&before.animeFaceAvailable))
      throw new CommandError('调整面部阴影前请先启用动漫面部绑定。')
    if(field.type==='boolean'){
      if(typeof value!=='boolean')throw new CommandError(id+' 应为布尔值。')
      continue
    }
    const steps=(value-field.min)/field.step
    if(Math.abs(steps-Math.round(steps))>1e-7)
      throw new CommandError(id+' 的步长无效。请使用 '+field.step+' 的倍数。')
  }
  const changed=Object.keys(settings).some(id=>settings[id]!==values[id])
  if(!changed&&before.mode===mode&&before.renderStyle===renderStyle&&before.animeFace===face)return before

  const state=ctx.s
  ctx.edit(({look})=>{
    selectPreviewMode(look,mode)
    selectFillPipeline(look,renderStyle)
    if(animeFace!==undefined)look.animeFace=animeFace
    if(changed)setPipelineValues(look,pipeline,{...values,...settings})
  },'commit',{panel:true})
  if(ctx.s!==state)throw new CommandError('编辑器拒绝了此预览。请检查后重试。')
  return readPreview(ctx)
}
