import {CommandError} from './errors.js'
import {projectStore} from '../app/project-catalog.js'
import {isRigged} from '../rig/modes.js'
import {validAsset} from '../platform/project-file.js'

export async function run(ctx,name,args,{signal,progress}){
  signal.throwIfAborted()
  if(!projectStore||projectStore.connected===false)
    throw new CommandError('请在“打开”或“另存为”中选择并授权项目文件夹。')
  const folderId=projectStore.id
  const current=()=>ctx.origin.folderId===folderId?ctx.origin.file??null:null
  switch(name){
    case 'humanoit_list_projects':{
      const rows=await projectStore.list()
      const start=args.offset??0,end=start+100
      return {files:rows.map(row=>row.file).sort().slice(start,end),
        nextOffset:end<rows.length?end:null,current:current()}
    }
    case 'humanoit_open_project':{
      progress('正在打开项目…')
      const opened=await ctx.files.open({file:args.name,folderId},signal)
      if(!opened||current()!==args.name)throw new CommandError('无法打开此文件。请检查项目列表和任何编辑器警告。')
      return {file:current()}
    }
    case 'humanoit_save_project':{
      if(args.expectedFile!==undefined&&current()!==args.expectedFile)
        throw new CommandError('活动项目已更改，未保存任何内容。请使用 humanoit_list_projects 验证工作副本。')
      if(!args.name&&(!current()?.endsWith('.humanoit')||!ctx.origin.version))
        throw new CommandError('请提供新名称，将此文档另存为 .humanoit 项目。')
      progress('正在保存项目…')
      try{await ctx.files.saveProject(args.name,signal)}
      catch(e){
        if(e.status===409)throw new CommandError('该名称已被占用或文件已在磁盘上更改。请使用新名称另存为。')
        throw new CommandError('无法保存。请检查文件夹权限和编辑器警告。')
      }
      return {file:current()}
    }
    case 'humanoit_export':return exportGlb(ctx,args,folderId,signal,progress)
    default:throw new CommandError('未知文件操作。')
  }
}

async function exportGlb(ctx,{preset,name,textureSize=ctx.resolution},folderId,signal,progress){
  if(preset!=='rigged'&&ctx.s.engine!=='epic')
    throw new CommandError('此角色仅支持 rigged 预设。')
  if(preset==='animation'&&!isRigged(ctx.s))
    throw new CommandError('请先在“姿势 → 绑定”中构建动画绑定。')
  const result=await ctx.task('正在准备 GLB 导出…',async()=>{
    const {exportAsset}=await import('../app/export.js')
    signal.throwIfAborted()
    const resolution=ctx.resolution
    try{
      ctx.resolution=textureSize
      progress('正在准备 GLB。请在编辑器中查看任何导出条款。')
      return await exportAsset(ctx,preset==='rigged'?'glb':preset,async(data,suggested)=>{
        const file=name?name+'.glb':suggested
        if(!validAsset(file)||!file.endsWith('.glb'))throw new CommandError('请提供有效的导出名称。')
        const bytes=data instanceof Uint8Array?data:new Uint8Array(data)
        signal.throwIfAborted()
        progress('正在将 GLB 写入项目文件夹…')
        const saved=await projectStore.saveGlb(file,bytes,folderId,signal)
        if(saved.file!==file||!saved.version)throw Error('无法验证 GLB。')
        ctx.notify('已将 '+file+' 导出到项目文件夹。')
        return {file,bytes:bytes.byteLength,preset,textureSize}
      })
    }catch(error){
      if(error instanceof CommandError)return error
      if(error.status===409)return new CommandError('请选择新的导出名称。已有文件绝不会被替换。')
      if(error.status===413)return new CommandError('GLB 超过 256 MB。请降低贴图尺寸。')
      throw error
    }finally{ctx.resolution=resolution}
  })
  if(result instanceof CommandError)throw result
  if(result===false)throw new CommandError('导出已在编辑器中取消。')
  if(!result)throw new CommandError('无法导出 GLB。请检查编辑器警告。')
  return result
}
