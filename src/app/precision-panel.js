import {smoothingPanel} from './face-smoothing.js'
import {lipTools,lipMaterialPanel} from '../lips/panel.js'
import {anatomy} from '../head/anatomy.js'
import {regionalPresets} from '../precision/region-presets.js'
import {button,choose,div,section,slider,titleRow,clamp} from './ui.js'
import {pointPanel} from './precision-points.js'
import {referencePanel} from './precision-reference.js'
import {gazePad,setGaze} from './gaze.js'
import './precision-panel.css'

const sides=['left','right']
const regions=['Skeleton','Tissue','Brows','Eyes','Nose','Lips','Cheeks','Chin','Outline','Upper jaw','Lower jaw']
const regionNames={Skeleton:'骨骼',Tissue:'软组织',Brows:'眉毛',Eyes:'眼睛',Nose:'鼻子',Lips:'嘴唇',Cheeks:'脸颊',Chin:'下巴',Outline:'轮廓','Upper jaw':'上颌','Lower jaw':'下颌'}
const regionName=r=>regionNames[r]??r
export function precisionState(ctx){
  return ctx.precision??={mode:'Regions',region:'Eyes',side:'Both',group:'Eyes',vertex:3896,mirror:true,photoOpacity:48,angle:'Front'}
}
export function startPrecision(ctx,requested){
  const ui=precisionState(ctx)
  if(regions.includes(requested))ui.region=requested
  if(['Reference','Points','Smooth'].includes(requested))ui.mode=requested
  ui.armSmooth=requested==='Smooth'
}
export function selectPrecision(ctx,region){
  const ui=precisionState(ctx)
  ui.mode='Regions';ui.region=region;ui.visitedPoints=false
  ctx.switchSub('Precision')
  frameRegion(ctx,region)
}
function frameRegion(ctx,region){
  if(region==='Eyes'){
    ctx.eyeSelection=precisionState(ctx).side.toLowerCase()
    ctx.focus('eyes')
  }else ctx.focus(region==='Lips'?'mouth':'head')
}

function setValue(s,side,id,value){
  const map=((s.head.anatomy??={})[side]??={})
  if(value)map[id]=value
  else delete map[id]
}
export function anatomyRows(ctx,controls,shapeEdit,side='Both'){
  return controls.map(({id,label,paired})=>{
    const active=paired||side==='Both'?sides:[side.toLowerCase()]
    const read=k=>ctx.s.head.anatomy?.[k]?.[id]??0
    const mean=()=>active.reduce((sum,k)=>sum+read(k),0)/active.length
    const gap=()=>active.length===2?Math.abs(read('left')-read('right'))*.5:0
    return slider(ctx,{id,label,min:-100,max:100,step:.5},mean,(v,phase)=>shapeEdit(id,phase,s=>{
      const diff=v-mean()
      for(const k of active)setValue(s,k,id,clamp(read(k)+diff,-100,100))
    }),{bounds:()=>({min:gap()-100,max:100-gap()}),disabled:()=>gap()>=100,
      saved:s=>active.map(k=>s.head.anatomy?.[k]?.[id]??0),
      restore:base=>ctx.edit(s=>active.forEach(k=>setValue(s,k,id,base.head.anatomy?.[k]?.[id]??0)))})
  })
}
function regionPanel(ctx,ui,shapeEdit,shapeRow){
  const {region,side}=ui
  const regionLabel=({Eyes:'眼睛',Lips:'嘴唇',Cheeks:'脸颊'})[region]||regionName(region)
  const controls=anatomy[region]
  const {apply,presets}=regionPresets(ctx,region,side)
  const frame=button('聚焦'+regionName(region),()=>frameRegion(ctx,region),'Focus','link')
  const intro=div('pad stack',titleRow('区域',frame),
    choose('造型区域',regions.map(r=>[r,regionName(r)]),region,v=>{
      ui.region=v;ui.visitedPoints=false;ctx.panel();ctx.repaint()
      if(['eyes','mouth'].includes(ctx.crop))frameRegion(ctx,v)
    },'precision-grid'),
    region==='Lips'?lipTools(ctx):null,
    titleRow('角色侧别'),choose('角色侧别',[['Both','双侧'],['Left','左侧'],['Right','右侧']],side,v=>{
      ui.side=v;ctx.panel(true)
      if(region==='Eyes'&&ctx.crop==='eyes')frameRegion(ctx,region)
    }),titleRow(region==='Lips'?'唇形预设':regionLabel+'预设',button('恢复默认',()=>apply({}),'RotateCcw','link')),
    div('chip-grid',presets))
  const result=[intro]
  if(region==='Lips')result.push(
    section(ctx,'嘴部大小与位置',ctx.body.head.controls.filter(c=>c.group==='Mouth').map(shapeRow)),
    lipMaterialPanel(ctx))
  if(region==='Skeleton')result.push(div('pad bal-info','在“表情”中设置“张开下颌”或“移动下颌”，即可在运动中查看枢轴与滑动控件。更改任一下颌后请在侧面检查咬合。'))
  if(region==='Tissue')result.push(div('pad bal-info','颊下深度会将颧骨下方的皮肤向内牵引。面颊脂肪垫提升会将丰满度移向颧嵴。使用“双侧”可保留当前左右差异。'))
  if(controls.some(c=>c.structural)){
    result.push(section(ctx,'结构',anatomyRows(ctx,controls.filter(c=>c.structural),shapeEdit,side),true,null,region))
  }
  if(region==='Brows'){
    result.push(section(ctx,'眉形与粗细',anatomyRows(ctx,controls.filter(c=>c.groom),shapeEdit,side),true))
    result.push(div('pad',button('颜色、密度与柔和度',()=>{ctx.tabs.Hair='Brows & lashes';ctx.switchTab('Hair')},'','secondary fill')))
  }
  result.push(section(ctx,region==='Brows'?'眉毛运动与支撑':regionLabel+'调整',anatomyRows(ctx,controls.filter(c=>!c.structural&&!c.groom),shapeEdit,side),true))
  if(region==='Eyes'){
    const pad=gazePad(()=>ctx.s.head.expression,(x,y,p)=>ctx.edit(s=>setGaze(s.head,x,y),p))
    ctx.watch(pad.refresh)
    result.push(section(ctx,'视线与运动',[pad.root,ctx.eyes.control]))
  }
  if(region==='Skeleton'||region.endsWith('jaw'))result.push(div('pad',button('牙齿与咬合',()=>{ctx.featureTool='teeth';ctx.switchSub('Features')},'Smile','secondary fill')))
  return result
}
export function precisionPanel(ctx,balance,shapeEdit,shapeRow){
  const ui=precisionState(ctx)
  const tabs=choose('精调工具',[['Regions','区域'],['Points','点位'],['Smooth','平滑'],['Reference','参考图']],ui.mode,mode=>{
    ui.mode=mode;ctx.adding=false
    ui.armSmooth=mode==='Smooth'
    if(mode==='Points'){
      ctx.eyes.set('off')
      if(['Eyes','Nose','Lips'].includes(ui.region)&&!ui.visitedPoints){
        ui.group=ui.region;ui.vertex={Eyes:3896,Nose:17088,Lips:6135}[ui.group]
      }
      ui.visitedPoints=true
    }
    ctx.panel();ctx.repaint()
  })
  const header=div('pad stack',balance.root,
    titleRow('精调',button('面部文件',()=>ctx.faceFiles(),'FolderOpen','link')),tabs)
  const contents=ui.mode==='Regions'?regionPanel(ctx,ui,shapeEdit,shapeRow):
    ui.mode==='Points'?pointPanel(ctx,ui):ui.mode==='Smooth'?smoothingPanel(ctx,ui):referencePanel(ctx,ui)
  return div('param-body precision-panel',header,contents)
}

export function regionPresets(ctx,region,side){
  const controls=anatomy[region]
  const apply=values=>ctx.edit(s=>{
    for(const {id,paired} of controls){
      for(const k of paired||side==='Both'?sides:[side.toLowerCase()])setValue(s,k,id,values[id]??0)
    }
  })
  const presets=Object.entries(regionalPresets[region]).map(([name,values])=>
    button(name,()=>apply(values),'','chip','将'+regionName(region)+'替换为'+(side==='Both'?'双侧':'角色'+({left:'左侧',right:'右侧'}[side.toLowerCase()]??side.toLowerCase()))))
  return {apply,presets}
}
