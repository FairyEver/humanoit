import {watchPreview} from '../studio/preview-stats.js'
import {attr,div,icon,pressed,span,tool} from './ui.js'

export function previewDiagnostics(ctx){
  const label='预览诊断'
  const fields={
    fps:'编辑器 FPS',frame:'帧',peak:'峰值帧',
    preview:'预览 FPS',calls:'绘制调用',triangles:'三角形',
    geometries:'几何体',textures:'贴图',programs:'着色程序'
  }
  const values={}
  const grid=div('preview-metrics')
  for(const [key,name] of Object.entries(fields)){
    values[key]=span('','—')
    grid.append(div('',span('',name),values[key]))
  }
  const panel=attr(div('preview-diagnostics',div('diagnostics-head',icon('Activity',14),label),grid),
    {id:'preview-diagnostics',role:'group','aria-label':label})
  panel.hidden=true
  const toggle=pressed(tool('Activity',label,()=>{
    panel.hidden=!panel.hidden
    pressed(toggle,!panel.hidden)
    attach()
    if(!panel.hidden)ctx.stage.render()
  },'puck'),false)
  toggle.setAttribute('aria-controls',panel.id)
  const count=new Intl.NumberFormat('en-US',{maximumFractionDigits:0})
  function report(stats){
    for(const [key,value] of Object.entries(stats)){
      let text=value==null?'—':count.format(value)
      if(key==='frame'||key==='peak')text=value.toFixed(1)+' ms'
      if(key==='preview'&&!value)text='空闲'
      if(values[key].textContent!==text)values[key].textContent=text
    }
  }
  let stop
  function attach(){
    stop?.()
    stop=null
    if(panel.hidden)return
    for(const node of Object.values(values))node.textContent='—'
    stop=watchPreview(ctx.stage.renderer,report)
  }
  return {toggle,panel,attach}
}
