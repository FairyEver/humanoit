import {CommandError} from './errors.js'
import {preference} from '../app/preferences.js'
import {saveAsset} from '../app/storage.js'
import {setHairStyle} from '../hair-studio/library.js'
import {authorHair} from '../hair-studio/author.js'
import {designHair,finishDesign} from '../hair-studio/design/fit.js'
import {encodeAsset} from '../hair-studio/import.js'
import {validateGroom} from '../hair-studio/curves.js'
import {fitShape} from '../hair-studio/fit-shape.js'
import {commitShape} from '../hair-studio/shape-stroke.js'
import {inspectLocks} from '../hair-studio/design/inspect.js'

const drafts=new WeakMap()
function snapshot(ctx){
  const {look,attachments}=ctx.s
  return JSON.stringify([ctx.saveId,look.hair,look.hairColor,look.showHair,look.head,look.groom,attachments.groom?.id,ctx.s.head])
}
function remember(ctx,design){
  const token=crypto.randomUUID()
  drafts.set(ctx,{token,design,s:ctx.s,body:ctx.body,key:snapshot(ctx)})
  return token
}
function verify(ctx,token,guard){
  guard()
  const record=drafts.get(ctx)
  if(!record||record.token!==token||record.s!==ctx.s||record.body!==ctx.body||record.key!==snapshot(ctx))
    throw new CommandError('角色或提案已更改。请检查当前发型并重新提出方案。')
  if(ctx.motion?.active||ctx.motion?.dynamic)throw new CommandError('贴合发型前请暂停播放。')
  if(preference('hideResearchHair'))throw new CommandError('仅研究用发型已隐藏。请使用已解除限制的库样式。')
  return record
}
export function cleanup(ctx){drafts.delete(ctx)}
export async function run(ctx,name,args,{guard}){
  if(ctx.s.engine!=='epic')throw new CommandError('Hair Studio 仅支持 MetaHuman 角色。')
  if(name==='humanoit_measure_hair_guides'){
    const studio=ctx.stage.figure.studio
    const {look}=ctx.s
    if(look.hair!=='studio'||!look.groom?.strandOnly||!look.groom.lockGroups?.length||
        !studio?.root.visible||!studio.styled||!studio.base?.src||ctx.motion?.active||ctx.motion?.dynamic)
      throw new CommandError('请暂停播放并显示已应用的、具有命名发束的发丝设计。')
    const groups=look.groom.lockGroups.filter(g=>!args.groups||args.groups.includes(g.name))
    if(args.groups&&args.groups.length!==groups.length)throw new CommandError('请使用唯一且准确的组名。')
    return {locks:inspectLocks(studio,groups)}
  }
  if(name==='humanoit_design_hair'){
    let plan
    try{
      plan=designHair(args.design)
      authorHair(plan.recipe)
    }catch(error){
      if(/^Unknown curl group|^No curlable locks/.test(error.message))throw new CommandError(error.message)
      throw new CommandError('无效的发束配方。请检查遗漏项、唯一名称、组数量、发根位置和路径间距。')
    }
    return {proposal:remember(ctx,args.design),groups:plan.recipe.locks.map(l=>l.name),
      front:plan.front,profile:plan.profile,curls:plan.curls,warnings:plan.warnings,researchOnly:true}
  }
  if(name==='humanoit_apply_hair_design'){
    const {design}=verify(ctx,args.proposal,guard)
    if(!design)throw new CommandError('替换发型前请先创建新提案。')
    const {data,groom,color,name:title}=authorHair(designHair(design).recipe)
    finishDesign(groom,design)
    const item=await saveAsset(encodeAsset(data),title)
    verify(ctx,args.proposal,guard)
    const next=ctx.snapshot()
    setHairStyle(next,{groom,color,item,name:title})
    next.look.head=ctx.s.look.head
    cleanup(ctx)
    const ok=await ctx.task('正在贴合发型…',()=>ctx.replace(next,{fit:false,keep:true,id:ctx.saveId}))
    if(!ok)throw new CommandError('编辑器无法应用此发型。请检查当前文档。')
  }else if(name==='humanoit_fit_hair_groups'){
    const record=verify(ctx,args.revision,guard)
    const studio=ctx.stage.figure.studio
    if(record.design||!studio.root.visible||!studio.styled||!ctx.s.look.groom?.strandOnly)
      throw new CommandError('请使用应用可见发型设计后返回的 revision。')
    const groom=structuredClone(ctx.s.look.groom)
    const guideFilter=args.groups&&new Set()
    for(const group of args.groups??[]){
      const selected=groom.lockGroups.find(g=>g.name===group)
      if(!selected)throw new CommandError('未知的发型组。请使用已应用设计中的准确名称。')
      for(const id of selected.guides)guideFilter.add(id)
    }
    const stroke=fitShape(studio.styled,args.adjust,{guideFilter})
    if(!stroke)throw new CommandError('引导线没有移动。请检查选择项和调整参数。')
    commitShape(groom,stroke)
    validateGroom(groom,true)
    ctx.edit(s=>{s.look.groom=groom},'commit',{panel:true})
    if(ctx.s.look.groom!==groom)throw new CommandError('无法提交引导线编辑。')
  }else throw new CommandError('未知的发型命令。')
  return {revision:remember(ctx),groups:ctx.s.look.groom.lockGroups.map(g=>g.name),
    researchOnly:true,visible:!!ctx.stage.figure.studio.root.visible}
}
