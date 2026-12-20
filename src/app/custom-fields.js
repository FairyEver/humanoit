import {customDefaults,refinementDefaults,scheduleKeys,faceDefaults,faceScheduleKeys} from '../conform/custom/index.js'
import {h,div,span,select,attr,button,toggle,info,fmt} from './ui.js'

export function numeric(label,initial,change,{min=0,max=1000,step='any',integer=false}={}){
  const input=attr(h('input','scan-num'),{type:'number','aria-label':label,step,min,max})
  input.value=initial
  input.onchange=()=>{
    const value=input.valueAsNumber
    if(!Number.isFinite(value)||value<min||value>max||(integer&&!Number.isInteger(value))){
      input.value=initial;return
    }
    change(value);initial=value
  }
  input.onkeydown=e=>{
    if(e.key==='Enter')input.blur()
    if(e.key==='Escape'){e.preventDefault();input.value=initial;input.blur()}
  }
  return input
}
export const line=(name,el)=>div('scan-row',span('',name),el)
export function range(label,value,change,{min=0,max=1,step=.01,unit='%'}={}){
  const input=attr(h('input','track'),{type:'range','aria-label':label,min,max,step})
  input.value=value
  const text=v=>unit==='%'?Math.round(v*100)+unit:fmt(v,1)+unit
  const reading=span('scan-reading',text(value))
  input.oninput=()=>{reading.textContent=text(+input.value);change(+input.value)}
  return div('scan-range',span('',label),input,reading)
}
function color(label,value,change){
  const input=attr(h('input'),{type:'color','aria-label':label})
  input.value=value
  input.oninput=()=>change(input.value)
  return h('label','scan-tint',input,span('',label))
}
const schedules={icp:'表面',icpTol:'匹配阈值',normalCompat:'法线匹配',keypoint:'特征点',regGlobal:'全局形状',regLocal:'局部形状',regProportions:'比例',regPose:'姿势',modelRegularization:'面部模型',patchSmoothness:'面片平滑度'}
const curves=[['0','固定'],['1','线性'],['2','二次'],['3','对数']]
const refineLabels={iterations:'迭代次数',vertexWeight:'表面权重',keypoint:'特征点权重',laplacian:'拉普拉斯平滑',strain:'拉伸',bending:'弯曲',vertexReg:'顶点正则化',icpTol:'匹配阈值'}
const int={integer:true,max:100,step:1}
const iteration=(label,model,key,changed,opts)=>line(label,numeric(label,model[key],v=>{model[key]=v;changed()},opts))
export const fold=(name,...children)=>h('details','scan-fold',h('summary','',name),div('scan-stack',children))
function weights(settings,keys,changed,prefix=''){
  const table=div('scan-table',span('','权重'),span('','起始'),span('','结束'),span('','曲线'))
  for(const key of keys){
    const max=key==='normalCompat'?1:10000,name=prefix+schedules[key]
    const num=(suffix,label)=>numeric(name+' '+label,settings[key+suffix],v=>{settings[key+suffix]=v;changed()},{max})
    const end=num('End','结束')
    const curve=select(name+' 曲线',curves,settings[key+'Curve'],value=>{
      settings[key+'Curve']=+value;end.disabled=!+value;changed()
    },'slim')
    end.disabled=!settings[key+'Curve']
    table.append(span('',schedules[key]),num('','起始'),end,curve)
  }
  return table
}
export function faceFields(store,changed,redraw){
  const f=store.faceSettings
  return fold('面部求解器',
    iteration('面部迭代次数',f,'iterations',changed,int),
    iteration('阻尼',f,'lmDamping',changed,{max:100}),
    weights(f,faceScheduleKeys,changed,'面部·'),
    button('重置面部设置',()=>{store.faceSettings={...faceDefaults};changed();redraw()},'RotateCcw','link'))
}
export function manualFields(store,changed,redraw){
  const settings=store.settings
  const table=weights(settings,scheduleKeys,changed)
  const field=(label,key,opts)=>iteration(label,settings,key,changed,opts)
  return div('scan-stack',field('身体迭代次数','iterations',int),field('姿势链','poseChain',{max:100}),
    toggle('对称求解',settings.symmetry,on=>{settings.symmetry=on;changed()}),
    table,
    fold('颈部接缝',toggle('平滑颈部接缝',settings.applyNeckSeamSmoothing,v=>{settings.applyNeckSeamSmoothing=v;changed()}),
      field('接缝迭代次数','seamIterations',int),field('平滑强度','seamLaplacian',{max:2}),field('接缝环数','seamRings',int)),
    button('重置手动设置',()=>{store.settings={...customDefaults};changed();redraw()},'RotateCcw','link'))
}
export function refinementFields(store,changed,redraw){
  return fold(store.auto?'优化顶点设置':'顶点优化',
    store.auto&&info('这些设置仅控制“优化顶点”。“运行贴合”使用自动调度方案。'),
    Object.keys(refineLabels).map(k=>iteration(refineLabels[k],store.refinement,k,changed,k==='iterations'?int:{})),
    info('“优化顶点”会保留当前形状和姿势控制，并基于扫描重新计算表面偏移。'),
    button('重置优化设置',()=>{store.refinement={...refinementDefaults};changed();redraw()},'RotateCcw','link'))
}
export function viewFields(store,invalidate){
  const setter=key=>v=>{store[key]=v;invalidate()}
  return fold('视口显示',
    line('绘制顺序',select('绘制顺序',[['depth','表面深度'],['scan','扫描置顶'],['guide','模型置顶']],store.style,setter('style'),'slim')),
    div('scan-colors',color('扫描',store.scanColor,setter('scanColor')),color('模型',store.guideColor,setter('guideColor'))),
    range('扫描不透明度',store.opacity,setter('opacity')),range('模型不透明度',store.guideOpacity,setter('guideOpacity')),
    toggle('显示拓扑',store.wire,setter('wire')))
}
export function pointFields(store,invalidate){
  const setter=key=>v=>{store[key]=v;invalidate()}
  return div('scan-stack',
    toggle('显示全部预设点',store.showAll,setter('showAll')),
    toggle('显示连接线',store.lines,setter('lines')),
    range('标记大小',store.pointSize,setter('pointSize'),{min:.1,max:5,step:.1,unit:'×'}),
    div('scan-colors',color('扫描点',store.pinColor,setter('pinColor')),color('模型点',store.markerColor,setter('markerColor'))))
}
