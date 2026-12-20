import {div,span,button,h,fmt,download,slug,info,tool,attr} from './ui.js'
import './range-report.css'

// Probe engine bounds against the visible identity without perturbing the
// native solver's in-progress state. Scale, target and fit are separate inputs.
export function rangeReport(ctx){
  const b=ctx.body,m=ctx.model,s=ctx.s
  const values=m.creatorValues||m.values,scale=ctx.activeFile?.scale||1
  const height=values[0],target=s.targets[0]
  const query=opts=>b.native.ranges({height,scale,target,...opts})
  const fixed=query({scaleByHeight:false})
  const standard=query({scaleByHeight:true})
  const current=query(s.ranges)
  const rows=b.controls.map(c=>{
    const k=c.id,d=b.contours[k]
    const provided=Number.isFinite(d.minInputValue)&&Number.isFinite(d.maxInputValue)
    const variable=Number.isFinite(d.minVariableInputRange?.lower)&&Number.isFinite(d.maxVariableInputRange?.upper)
    return {id:k,label:c.label,group:c.group,unit:c.metric?'cm':'',editable:!ctx.fixed&&!c.diagnostic,
      origin:provided||variable?'DNA':'全局扫描',fixed:fixed[k],default:standard[k],active:current[k],
      target:s.targets[k]??null,fit:values[k],sculpt:m.values[k]}
  })
  return {model:s.name,height,heightTarget:target??null,scale,settings:{...s.ranges},rows}
}
export function rangeDialog(ctx){
  const report=rangeReport(ctx),{settings}=report
  const dialog=attr(h('dialog','window limits-window'),{'aria-label':'体形目标范围'})
  const close=()=>dialog.close()
  dialog.onclose=()=>dialog.remove()
  const title=div('modal-top',h('h2','','体形目标范围'),tool('X','关闭对话框',close))
  const status=div('limits-status',
    span('','身高 '+fmt(report.heightTarget??report.height,2)+' cm'+(report.heightTarget!==null?' 已固定':'')),
    span('','缩放 '+fmt(report.scale,4)),
    span('',settings.scaleByHeight?'按身高缩放':'固定范围'),
    span('',settings.creatorFit?'Creator 脂肪拟合':'稳定脂肪拟合'),
    span('',settings.unlock?'已解锁 ×'+fmt(settings.multiplier,2):'标准范围'))
  const table=h('table','limits-table'),rows=h('tbody')
  const columns=['测量项','来源','固定','当前身高','当前范围','已固定','拟合值','雕刻值']
  const row=h('tr','',columns.map(x=>h('th','',x)))
  table.append(h('thead','',row),rows)
  const bounds=range=>fmt(range.min,2)+' – '+fmt(range.max,2)
  const cell=n=>n==null?'—':fmt(n,2)
  for(const c of report.rows){
    const line=h('tr','',h('th','',c.label),[c.origin,bounds(c.fixed),bounds(c.default),c.editable?bounds(c.active):'只读',cell(c.target),cell(c.fit),cell(c.sculpt)].map(txt=>h('td','',txt)))
    if(c.target!=null)line.classList.add('constrained')
    if(c.editable&&(c.fit<c.active.min||c.fit>c.active.max))line.children[6].classList.add('outside')
    rows.append(line)
  }
  const text=info('所有长度均以 cm 为单位。脂肪、肌肉量与男性化/女性化没有单位。标准范围来自体形 DNA 与 Creator 全局控制扫描，用于限定可输入的目标值。其他调整可能产生超出这些范围的拟合结果。')
  const footer=div('modal-bottom',button('下载精确数值',()=>download(JSON.stringify(report,null,2),slug(report.model)+'-ranges.json','application/json'),'Download','secondary'),button('完成',close,'','primary'))
  dialog.append(title,div('limits-context',status,text),div('limits-scroll',table),footer)
  document.body.append(dialog)
  dialog.showModal()
}
