import {isCharacterFile,writeCharacterFile,writeRecords} from '../epic/package-writer.js'
import {epicExportNotice} from '../epic/export-terms.js'
import {confirmExport} from './download.js'
import {confirmHairExport,exportGroom,includeHairNotice} from '../hair-studio/export-terms.js'
import {isRigged} from '../rig/schema.js'
import {download,slug} from './ui.js'
import {assemblyProjectFiles} from './storage.js'
import {zipSync,strToU8} from 'fflate'
import {capture} from './photo.js'
import {measurementRows} from './measurement-report.js'
const quote=v=>'"'+String(v??'').replaceAll('"','""')+'"'
function wardrobeNote({included,omitted}){
  const names=items=>items.map(({name,type,inactiveMarks:n})=>{
    const label=(name||type).replace(/[\r\n]/g,' ')
    return n?label+'（'+n+' 处未激活损伤）':label
  }).join(', ')
  const lines=[]
  if(included.length)lines.push('已包含 '+names(included)+'。')
  if(omitted.length)lines.push('已省略 '+names(omitted)+'。没有可见网格。')
  return lines.join(' ')
}
export function measurements(ctx){
  const rows=[['分组','测量项','单位','目标','拟合','含雕刻','最小目标','最大目标','只读']]
  for(const row of measurementRows(ctx))
    rows.push([row.group,row.label,row.unit,row.target,row.fitted,row.value,row.min,row.max,row.readOnly])
  return rows.map(r=>r.map(quote).join(',')).join('\r\n')+'\r\n'
}
export async function exportAsset(ctx,kind,save=download){
  if(!isCharacterFile(kind)&&!['glb','obj','assembly','animation','game','csv','maps','faceMaps'].includes(kind))
    throw Error('不支持的导出格式。')
  if(ctx.s.engine==='epic'&&kind!=='csv'&&!await confirmExport(kind))return false
  const studio=ctx.stage?.figure?.studio
  if(!await confirmHairExport(exportGroom(ctx.s.look,studio,kind),studio?.asset,studio?.assetId))return false
  const run=()=>ctx.eyes ? ctx.eyes.still(()=>exportStill(ctx,kind,save)) : exportStill(ctx,kind,save)
  const inspecting=ctx.model?.head?.inspectTeeth||ctx.drawnDentalPose
  try{
    if(inspecting){ctx.suspendDental=true;ctx.draw()}
    return await (ctx.motion?ctx.motion.still(run):run())
  }finally{
    if(inspecting){ctx.suspendDental=false;ctx.draw();ctx.repaint()}
  }
}
async function exportStill(ctx,kind,download){
  const {s}=ctx
  const name=slug(s.name)
  const clothing=s.look.clothing!==false&&(s.wardrobe?.items.some(item=>item.visible!==false)||
    ['outer','bottom','head'].some(k=>s.look[k]&&s.look[k]!=='none'))
  let posed,animation
  const posedOptions={state:s,onGarments:report=>{posed=report}}
  const animationReport=report=>{animation=report}
  if(kind==='animation'||kind==='game'){
    const {exportAnimation,exportGame}=await import('../rig/local.js')
    const write=kind==='game'?exportGame:exportAnimation
    const bytes=await write(ctx,name,animationReport)
    if(clothing)ctx.notify(wardrobeNote(animation)+(animation.included.length?' 实时布料与皮肤响应仅保留在 Humanoit 中。':''))
    return download(bytes,name+'-'+kind+'.glb','model/gltf-binary')
  }
  if(isCharacterFile(kind)){
    const file=await writeCharacterFile(ctx,kind)
    return download(file.bytes,name+file.suffix,file.type)
  }
  if(kind==='csv')return download(measurements(ctx),name+'.csv','text/csv',{covered:false})
  if(kind==='maps'||kind==='faceMaps'){
    const {textureBundle}=await import('../studio/material-export.js')
    const zip=await textureBundle(ctx.stage,ctx.resolution||2048,{faceOnly:kind==='faceMaps',
      progress:label=>ctx.dom.busy.textContent=label})
    return download(zip,name+(kind==='faceMaps'?'-face-maps':'-materials')+'.zip','application/zip')
  }
  const {glb,obj}=await import('../studio/rig-export.js')
  const {withBakedHair}=await import('../hair-studio/bake.js')
  return withBakedHair(ctx,async()=>{
  if(kind==='obj')return download(await obj(ctx.stage,name),name+'.obj','text/plain',{covered:s.engine==='epic'})
  if(kind==='assembly'){
    const state=ctx.snapshot(true)
    const files={
      ...await assemblyProjectFiles(state),
      'measurements.csv':strToU8(measurements(ctx)),
      'preview.png':new Uint8Array(await (await capture(ctx)).arrayBuffer()),
      'character.glb':await glb(ctx.stage,name,ctx.resolution,null,posedOptions)
    }
    includeHairNotice(files,state.look?.groom,ctx.stage.figure.studio?.asset,ctx.stage.figure.studio?.assetId)
    if(isRigged(s)){
      const {exportAnimation}=await import('../rig/local.js')
      files['animation.glb']=await exportAnimation(ctx,name,animationReport)
      if(s.rig.options?.multi){
        const {default:adapter}=await import('../rig/influences.js?raw')
        files['three/influences.js']=strToU8(adapter)
      }
    }
    files['README.txt']=strToU8([
        s.name,'',
        files['project.json']?'在 Humanoit 中打开此 ZIP 以编辑造型。如有需要，可在“姿势”中重建动画绑定。':
          '请保留原始 Humanoit 项目以编辑此导入的身份。其源文件不包含在此装配包中。',
        'character.glb 是以米为单位、Y-up 坐标的绑定模型。可见姿势即其绑定姿势。',
        '每个顶点包含四个权重影响和一张贴图图集。姿势修正已在当前姿势下烘焙。',
        ...(clothing?['character.glb 服装 · '+wardrobeNote(posed),
          '已摆姿势的服装使用已提交的垂坠结果、近似蒙皮权重与标准材质。',
          '袜子贴图保留已提交的破损。实时撕裂、织物高光、布料运动与皮肤响应仅保留在 Humanoit 中。']:[]),
        ...(isRigged(s)?['animation.glb 使用中性绑定与 1,185 个关节。请将表情形态与关节动画分开使用。',
        ...(clothing?['animation.glb 服装 · '+wardrobeNote(animation)]:[]),
        ...(animation?.included.length?['服装共用身体骨骼。极端姿势可能需要修正形态。']:[]),
        s.rig.options?.multi?'多权重 GLB。在 Three.js 中加载后，从 three/influences.js 调用 enableFullSkin(gltf.scene)。':'便携 GLB 每个顶点支持四个权重影响。']:[]),
        'state/ 包含两份 Creator 记录。可分别导入以传递体形或面部。',
        '预览图为导出时的摄影棚相机画面。',
        ...epicExportNotice
      ].join('\n'))
    const records=await writeRecords(ctx)
    files['state/'+name+'.body']=records.body
    files['state/'+name+'.face']=records.face
    const saved=await download(zipSync(files,{level:0}),name+'-assembly.zip','application/zip')
    if(saved&&!files['project.json'])ctx.notify('装配包已导出。请单独保存可编辑项目以保留导入的源文件。')
    return saved
  }
  const bytes=await glb(ctx.stage,name,ctx.resolution,null,posedOptions)
  if(clothing)ctx.notify(wardrobeNote(posed)+' 已应用姿势绑定。实时布料与皮肤响应仅保留在 Humanoit 中。')
  return download(bytes,name+'.glb','model/gltf-binary',{covered:s.engine==='epic'})
  })
}
