import {anatomy} from '../head/anatomy.js'
import {regionalPresets} from './region-presets.js'
import {button,div,pressed,h,clamp} from '../app/ui.js'

const regionNames={Overall:'整体',Dental:'牙齿',Skeleton:'骨骼',Tissue:'软组织',Brows:'眉毛',Eyes:'眼睛',Nose:'鼻子',Lips:'嘴唇',Cheeks:'脸颊',Chin:'下巴',Outline:'轮廓','Upper jaw':'上颌','Lower jaw':'下颌'}
const sideNames={Both:'双侧',Left:'左侧',Right:'右侧'}
const regionLabel=name=>regionNames[name]??name
let region='Overall',side='Both'
const sides=['left','right']
export function chooseRegion(name){
  if(name==='Dental'||Object.hasOwn(anatomy,name))region=name
}
export function anatomyPanel(panel,head,line,refresh,update,eyeTools,jawTools,dentalTools){
  const switcher=(items,active,select,label=regionLabel)=>{
    const bar=div('groups')
    for(const value of items)bar.append(pressed(button(label(value),()=>{select(value);refresh()}),value===active))
    panel.append(bar)
  }
  panel.append(h('h3','','造型区域'))
  switcher(['Overall','Dental',...Object.keys(anatomy)],region,v=>{region=v;panel.scrollTop=0;if(v==='Dental')dentalTools(true)})
  if(region==='Dental'){dentalTools();return true}
  if(region==='Overall')return false
  if(region==='Eyes')eyeTools(side)
  const jaw=region.endsWith(' jaw')
  if(jaw||region==='Skeleton'){jawTools();jawTools(true)}
  if(region==='Skeleton')panel.append(div('hint','枢轴与滑动会影响动态。请在表情中检查张口与侧向运动。'))
  const activeSides=paired=>paired||side==='Both'?sides:[side.toLowerCase()]
  panel.append(h('h3','','受试者侧别'))
  switcher(['Both','Left','Right'],side,v=>side=v,v=>sideNames[v]??v)
  const read=(s,id)=>head.anatomy?.[s]?.[id]??0
  const set=(s,id,value)=>{
    head.anatomy??={}
    const map=head.anatomy[s]??={}
    if(value)map[id]=value
    else delete map[id]
  }
  const presets=div('groups')
  for(const [name,values] of Object.entries(regionalPresets[region])){
    const preset=button(name,()=>{
      for(const {id,paired} of anatomy[region])for(const s of activeSides(paired))set(s,id,values[id]??0)
      update()
    })
    preset.title='替换'+(side==='Both'?'双侧':'仅'+sideNames[side])+'上的'+regionLabel(region)+'设置'
    presets.append(preset)
  }
  panel.append(h('h3','',regionLabel(region)+'预设'),presets,h('h3','',jaw?'结构调整':'微调'))
  if(jaw)panel.append(div('hint','结构会随面部移动牙弓。请使用轮廓滑块单独调整表面。'))
  let contours=false
  for(const {id,label,structural,paired} of anatomy[region]){
    if(id==='hairStart')panel.append(h('h3','','眉形与粗细'))
    const active=activeSides(paired)
    if(jaw&&!structural&&!contours){panel.append(h('h3','','轮廓'));contours=true}
    const mean=()=>active.reduce((sum,s)=>sum+read(s,id),0)/active.length
    // Keep the initial left-right difference when adjusting the pair.
    const gap=active.length===2?(read('left',id)-read('right',id))/2:0
    const limit=100-Math.abs(gap)
    const row=line(label,mean,v=>{
      for(const s of active)set(s,id,clamp(v+(s==='left'?gap:-gap),-100,100))
    },-limit,limit,.5,'','anatomy-'+id)
    if(!limit){
      for(const input of row.querySelectorAll('input,button'))input.disabled=true
      row.title='两侧已达到相反的极限值。请先调整其中一侧。'
    }
    row.ondblclick=e=>{
      if(e.target.closest('.readout'))return
      for(const s of active)set(s,id,0)
      update()
    }
    panel.append(row)
  }
  panel.append(button('重置'+regionLabel(region),()=>{
    for(const {id,paired} of anatomy[region])for(const s of activeSides(paired))set(s,id,0)
    update()
  },'RotateCcw','wide'),div('hint','「双侧」会同时调整两侧并保留它们之间的差值。双击标签可重置该项。'))
  return true
}
