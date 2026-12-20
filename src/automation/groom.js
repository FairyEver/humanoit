import {projectStore} from '../app/project-catalog.js'
import {preference} from '../app/preferences.js'
import {hairPackages,installed} from '../content/character-library.js'
import {cuts,settings,stride,validateGroom} from '../hair-studio/curves.js'
import {researchHair} from '../hair-studio/export-terms.js'
import {readPackageHair,readHairFile,setHairStyle} from '../hair-studio/library.js'
import {detailDefaults} from '../hair-studio/strand-detail.js'
import {cutBounds} from '../hair-studio/trim.js'
import {validHairstyle} from '../platform/hairstyles.js'
import {digest} from '../platform/web/projects.js'
import {CommandError} from './errors.js'
import {commitCurl,curlStroke} from '../hair-studio/lock-curl.js'
import {settingNames} from './groom-protocol.js'

const zones=['all','fringe','sides','back']
const revisions=new WeakMap()

// Revisions are local to the mounted character. Never send asset IDs, source
// archives or brush history to the assistant to implement optimistic edits.
function revision({s}){
  const {hair,hairColor,groom,head,showHair}=s.look
  const key=JSON.stringify([hair,hairColor,groom,head,showHair,s.attachments.groom?.id])
  if(revisions.get(s)?.key!==key)revisions.set(s,{key,id:crypto.randomUUID()})
  return revisions.get(s).id
}

function current(ctx){
  const {look,attachments}=ctx.s
  const studio=ctx.stage.figure.studio
  const groom=look.hair==='studio'?look.groom:null
  const editable=groom&&!groom.pending
  const bounds=editable&&groom.strandOnly&&studio.asset?.fibers&&cutBounds(studio.asset)
  const values=editable&&{...settings(groom.cut),...detailDefaults,strandDetail:false,...groom}
  return {
    revision:revision(ctx),groups:groom?.lockGroups?.map(g=>g.name)??[],cut:groom?.cut??look.hair,visible:look.hair==='studio'?!!studio.root.visible:
      look.hair!=='none'&&look.showHair!==false&&(!look.head||look.head==='none'||look.clothing===false),
    color:look.hair==='none'?null:look.hairColor,
    trim:bounds&&bounds.max>bounds.min?{mm:(groom.endHeight??bounds.min)-bounds.min,maxMm:bounds.max-bounds.min}:null,
    researchOnly:researchHair(groom,studio.asset,attachments.groom?.id),
    settings:editable?Object.fromEntries(settingNames.map(key=>[key,values[key]])):null,
    zones:Object.fromEntries(zones.slice(1).map((zone,i)=>[zone,editable?{...groom.zones[i+1]}:{}]))
  }
}

function check(ctx,expected,guard){
  guard()
  if(ctx.motion?.active||ctx.motion?.dynamic)throw new CommandError('编辑发型前请暂停播放。')
  if(expected!==revision(ctx))throw new CommandError('发型已更改。编辑前请重新列出发型。')
}

// The client can select a current version but cannot supply a file path.
async function catalog(signal){
  const styles=[{id:'none',name:'移除发型',source:'preset'},
    ...Object.entries(cuts).map(([cut,name])=>({id:'preset:'+cut,name,source:'preset',cut}))]
  let packagesAvailable=true,workspaceAvailable=false
  for(const item of hairPackages){
    try{
      if(await installed(item,signal))styles.push({id:'package:'+item.id,name:item.title,source:'package',item})
    }catch{packagesAvailable=false}
    signal.throwIfAborted()
  }
  if(projectStore&&projectStore.connected!==false){
    let rows
    try{rows=await projectStore.listHairstyles()}catch{/* Keep procedural cuts available. */}
    signal.throwIfAborted()
    if(Array.isArray(rows)){
      workspaceAvailable=true
      const valid=rows.filter(row=>validHairstyle(row?.file)&&row.version&&row.folderId===projectStore.id)
      const encoder=new TextEncoder()
      styles.push(...await Promise.all(valid.map(async row=>{
        const key=JSON.stringify([row.folderId,row.file,row.version])
        const id='workspace:'+await digest(encoder.encode(key))
        return {id,name:row.file.slice(0,-5),source:'workspace',row}
      })))
    }
  }
  return {styles,workspaceAvailable,packagesAvailable}
}

async function loadStyle(choice,signal,color){
  if(choice.row){
    const {file,folderId}=choice.row
    const bytes=await projectStore.readHairstyle(choice.row)
    signal.throwIfAborted()
    const style=await readHairFile(new File([bytes],file))
    return {...style,id:'folder:'+(folderId??'local')+':'+file}
  }
  if(choice.item)return readPackageHair(choice.item,signal)
  return {name:choice.name,groom:settings(choice.cut),color}
}

async function apply(ctx,choice,expected,{signal,guard,progress}){
  if(!choice)throw new CommandError('发型不可用或已更改。请重新列出发型。')
  const remove=choice.id==='none'
  let style
  if(!remove){
    progress('正在读取发型…')
    try{style=await loadStyle(choice,signal,ctx.s.look.hairColor)}
    catch{throw new CommandError('无法读取此发型。请检查文件或已安装扩展包，并重新列出发型。')}
    if(!style||choice.row&&choice.row.folderId!==projectStore.id)throw new CommandError('发型来源已更改。')
    if(researchHair(style.groom,undefined,style.item?.id)&&preference('hideResearchHair'))
      throw new CommandError('仅研究用发型已隐藏。请选择其他样式，或查看 设置 → 导出 → 素材用途。')
  }
  check(ctx,expected,guard)
  const next=ctx.snapshot()
  if(remove){
    Object.assign(next.look,{hair:'none',showHair:true})
    delete next.look.groom
    delete next.attachments.groom
  }else{
    setHairStyle(next,style)
    // The library UI normally removes headwear. A hair edit should not
    // silently undo a choice made by the apparel branch.
    next.look.head=ctx.s.look.head
  }
  const applied=await ctx.task('正在应用发型…',()=>ctx.replace(next,{fit:false,keep:true,id:ctx.saveId}))
  if(!applied)throw new CommandError('编辑器无法应用此发型。请检查编辑器警告。')
}

// A broad stroke uses the same guide hits as the Hair Studio comb. Root
// bindings, collision settling and follower generation stay in the renderer.
function combStroke(studio,zone,{deltaMm,t,side}){
  const {styled,base}=studio
  if(!studio.root.visible||!base||!styled)throw new CommandError('梳理前请显示已应用的发型。')
  const hits=[]
  for(const [i,region] of styled.zones.entries()){
    if(zone&&region!==zone)continue
    const x=base.src[i*stride+15]
    if(side&&(side==='left'?x>=0:x<0))continue
    hits.push([i,1])
  }
  if(!hits.length)throw new CommandError('此区域没有引导线。请尝试其他区域。')
  return {op:'Comb',hits,t,delta:deltaMm.map(v=>v/1000)}
}

function groom(ctx,{changes,comb,zone,trimMm}){
  const {look,attachments}=ctx.s
  if(look.hair!=='studio'||!look.groom||look.groom.pending)
    throw new CommandError('请先应用一个已完成的 Hair Studio 样式。')
  const next=structuredClone(look.groom)
  const index=zones.indexOf(zone)
  if(changes)Object.assign(index?(next.zones[index]??={}):next,changes)
  const studio=ctx.stage.figure.studio
  if(trimMm!==undefined){
    if(!next.strandOnly||!studio.asset?.fibers)throw new CommandError('修剪需要已完成的纯发丝发型。')
    const {min,max}=cutBounds(studio.asset)
    if(trimMm>max-min)throw new CommandError('修剪量超出安全长度。请检查 current.trim.maxMm。')
    if(trimMm)next.endHeight=min+trimMm
    else delete next.endHeight
  }
  if(comb)next.edits.push(combStroke(studio,index,comb))
  validateGroom(next,!!attachments.groom)
  ctx.edit(s=>{s.look.groom=next},'commit',{panel:true})
  if(ctx.s.look.groom!==next)throw new CommandError('编辑器拒绝了此发型整理编辑。')
}

export async function run(ctx,name,args,options){
  if(ctx.s.engine!=='epic')throw new CommandError('Hair Studio 需要 MetaHuman 身体。')
  const {guard,signal}=options
  if(name==='humanoit_curl_hair'){
    check(ctx,args.expected,guard)
    const {look,attachments}=ctx.s,studio=ctx.stage.figure.studio
    if(look.hair!=='studio'||!look.groom||look.groom.pending||!studio.root.visible||!studio.styled||studio.source?.visible)
      throw new CommandError('卷发前请显示已应用的发型。')
    if(researchHair(look.groom,studio.asset,attachments.groom?.id)&&preference('hideResearchHair'))
      throw new CommandError('仅研究用发型已隐藏。')
    const next=structuredClone(look.groom)
    let edit
    try{
      edit=curlStroke(studio.styled,next.lockGroups,args.curl,{zone:zones.indexOf(args.zone)})
      commitCurl(next,edit.stroke)
      validateGroom(next,!!attachments.groom)
    }catch(error){throw new CommandError(error.message)}
    ctx.edit(s=>{s.look.groom=next},'commit',{panel:true})
    if(ctx.s.look.groom!==next)throw new CommandError('编辑器拒绝了此卷发编辑。')
    return {current:current(ctx),changed:edit.changed,limited:edit.limited}
  }
  if(name==='humanoit_groom_hair'){
    check(ctx,args.expected,guard)
    groom(ctx,args)
  }else{
    if(name==='humanoit_apply_hairstyle')check(ctx,args.expected,guard)
    const {styles,...availability}=await catalog(signal)
    guard()
    if(name==='humanoit_list_hairstyles'){
      const start=args.offset??0,end=start+100
      return {current:current(ctx),...availability,nextOffset:end<styles.length?end:null,
        styles:styles.slice(start,end).map(({id,name,source})=>({id,name,source}))}
    }
    if(name!=='humanoit_apply_hairstyle')throw new CommandError('未知的发型操作。')
    check(ctx,args.expected,guard)
    await apply(ctx,styles.find(style=>style.id===args.id),args.expected,options)
  }
  return current(ctx)
}
