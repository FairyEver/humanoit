import {isRigged} from '../rig/modes.js'
import './digit-measure.css'
import {checkFingerNails} from './finger-nail-check.js'
import {measureExtremity,measurementCSV,sampleMetric,solveMeasurement,markerPosition} from '../extremities/measure.js'
import {h,div,span,button,attr,toggle,choose,info,titleRow,fmt,download,slug} from './ui.js'
import {tSide} from '../i18n/zh-CN.js'

const names=['Length','Width','Depth']
const dimLabels={Length:'长度',Width:'宽度',Depth:'深度'}
const labelZh={
  Thumb:'拇指',Index:'食指',Middle:'中指',Ring:'无名指',Little:'小指',
  'Big toe':'大脚趾','Second toe':'第二趾','Third toe':'第三趾','Fourth toe':'第四趾','Little toe':'小趾',
  'Wrist to middle MCP':'手腕至中指掌指关节','Index to little MCP':'食指至小指掌指关节',
  'Wrist to tip · chain':'手腕至指尖 · 骨链','Heel to toe · axial':'脚跟至脚尖 · 轴向',
  'Max width · axial':'最大宽度 · 轴向','Width at ball':'跖球处宽度','First to fifth MTP':'第一至第五跖趾关节',
  'PIP width':'PIP 宽度','shaft width':'指干宽度','Shaft width':'指干宽度',
  'Length':'长度','Width':'宽度','Depth':'深度',
  'PIP position':'PIP 位置','DIP position':'DIP 位置','IP position':'IP 位置','IP width':'IP 宽度','DIP width':'DIP 宽度',
  'Resting angle':'静息角度','Tip angle':'趾尖角度','Inner prominence':'内侧隆起','Resting roll':'静息翻转',
  'Joint width':'关节宽度','Joint crest height':'关节脊高度','Crest toward little toe':'脊线偏向小趾',
  'Inner shoulder lift':'内侧肩部抬升','Tip fullness':'趾尖饱满度','Tip bias toward little toe':'趾尖偏向小趾',
  'Tip taper':'趾尖收窄','Side offset':'侧向偏移','Tip pad':'趾垫','Nail bed length':'甲床长度','Nail bed width':'甲床宽度',
  'Joint bias toward little finger':'关节偏小指','PIP definition':'PIP 清晰度'
}
const zhLabel=s=>labelZh[s]??s
const sideNames=[['left','左侧'],['both','镜像'],['right','右侧']]
const report=(ctx,area,side)=>measureExtremity(ctx.body,ctx.model,area,side)
const all=rep=>[...rep.overall,...rep.rows.flatMap(r=>Object.values(r.metrics))]
const find=(rep,id)=>all(rep).find(x=>x.id===id)
const selected=(ctx,area)=>ctx.measureDigit?.[area]||(area==='Hands'?'middleLength':'bigtoeLength')
const active=ctx=>ctx.side==='right'?'right':'left'
export function digitSamples(ctx,force=false){
  if(ctx.sub!=='Measure'||!['Hands','Feet'].includes(ctx.tab)||ctx.s.engine!=='epic'||!force&&ctx.showDigitOverlay===false)return []
  const m=ctx.stage?.model||ctx.model
  if(!m?.joints||!ctx.model?.restJoints)return []
  const area=ctx.tab,id=selected(ctx,area)
  const sides=ctx.side!=='both'?[ctx.side]:ctx.crop==='hands'?['left']:['left','right']
  return sides.flatMap(side=>{
    const r=report(ctx,area,side),v=find(r,id)
    if(!v?.path?.length||v.mm==null)return []
    return [{side,id,mm:v.mm,points:v.path.map(k=>markerPosition(m,k).toArray())}]
  })
}
function assign(settings,id,side,value){
  const digits=settings.digits
  if(side==='both'){
    delete digits.left[id];delete digits.right[id]
    if(value===0)delete digits[id];else digits[id]=value
  }else digits[side][id]=value
}
function setTarget(ctx,metric,goal){
  const area=ctx.tab,id=metric.id,requested=ctx.side==='both'?['left','right']:[ctx.side]
  if(ctx.loading||isRigged(ctx.s)||!metric.control)return
  if(!Number.isFinite(goal)||goal<=0){ctx.notify('请输入正数测量值（毫米）。',true);ctx.refresh();return}
  if(requested.every(side=>Math.abs((find(report(ctx,area,side),id)?.mm??-1)-goal)<.005)){ctx.refresh();return}
  // Evaluate trial sculpts on a detached settings document. Only the final
  // bilateral answer is recorded in editor history. The comparison identity
  // and the independent pose controls stay unchanged throughout.
  const settings=ctx.snapshot(),answers=[]
  try{
    for(const side of requested){
      const solved=solveMeasurement(metric,goal,value=>{
        assign(settings,id,side,value)
        const m=ctx.fitIdentity(false,settings)
        return sampleMetric(ctx.body,m,area,side,id)?.mm
      })
      assign(settings,id,side,solved.value)
      answers.push({...solved,side})
    }
    ctx.edit(s=>{
      if(answers.length===2&&Math.abs(answers[0].value-answers[1].value)<1e-6)assign(s,id,'both',answers[0].value)
      else for(const a of answers)assign(s,id,a.side,a.value)
    })
    const missed=answers.filter(a=>a.limited)
    if(missed.length)ctx.notify('最接近拟合 · '+missed.map(a=>tSide(a.side)+' '+fmt(a.mm,2)+' mm').join(' · '))
  }catch(e){
    ctx.draw();ctx.repaint();ctx.notify(e.message,true)
  }
}
export function measurePanel(ctx){
  const area=ctx.tab,hand=area==='Hands'
  const sample=report(ctx,area,active(ctx))
  const root=div('param-body digit-measure')
  const left=choose('编辑侧',sideNames,ctx.side,v=>ctx.setDigitSide(v))
  const overlay=toggle('显示引导线',ctx.showDigitOverlay!==false,v=>{ctx.showDigitOverlay=v;ctx.guides.paint()})
  const csv=button('保存 CSV',()=>download(measurementCSV(ctx.body,ctx.model,{fingerWidths:hand}),slug(ctx.s.name)+'-hands-feet.csv','text/csv'),'FileSpreadsheet','link')
  const summary=div('digit-summary'),body=div('digit-numbers')
  const controls=new Map()
  const focus=button('聚焦'+(hand?'手部':'足部'),()=>ctx.focus(area.toLowerCase()),'Focus','link')
  const zoom=button('细节',()=>{
    const sample=digitSamples(ctx,true)[0]
    if(sample)ctx.view.detail(sample.points)
  },'ZoomIn','link','聚焦所选测量')
  const header=div('pad stack',left,div('split',overlay,zoom,focus))
  const group=div('digit-block',titleRow(hand?'手部尺寸':'足部尺寸',span('digit-unit','mm')))
  const grid=div('digit-grid',span('',''),...names.map(x=>span('digit-head',dimLabels[x])))
  function mark(id){
    ctx.measureDigit??={};ctx.measureDigit[area]=id
    refresh();ctx.guides.paint()
  }
  function field(metric,label){
    const id=metric.id
    const input=metric.control?attr(h('input','digit-value'),{type:'number',step:'0.1',min:'0.01','aria-label':label+'（mm）',inputmode:'decimal'}):
      button('',()=>mark(id),'','digit-value readonly',label)
    input.dataset.measure=id
    input.onfocus=()=>mark(id)
    if(metric.control){
      input.onchange=()=>{
        const current=find(report(ctx,area,active(ctx)),id)
        setTarget(ctx,current,input.valueAsNumber)
        input.value=fmt(find(report(ctx,area,active(ctx)),id).mm,2)
      }
      input.onkeydown=e=>{
        if(e.key==='Enter'){e.preventDefault();input.blur()}
        if(e.key==='Escape'){input.value=fmt(find(report(ctx,area,active(ctx)),id).mm,2);input.blur()}
      }
    }
    controls.set(id,input);return input
  }
  for(const row of sample.overall)group.append(div('digit-row',button(zhLabel(row.label),()=>mark(row.id),'','digit-name'),field(row,zhLabel(row.label))))
  for(const row of sample.rows){
    grid.append(button(zhLabel(row.label),()=>mark(row.id+'Length'),'','digit-name'))
    for(const k of names)grid.append(field(row.metrics[k],zhLabel(row.label)+' '+dimLabels[k]))
  }
  const second=div('digit-block',titleRow(hand?'手指':'脚趾',span('digit-unit','mm')),grid)
  const ratios=new Map()
  let widths
  if(hand){
    const sections=div('digit-grid',span('',''),...['PIP','指干','PIP ÷ 指干'].map(x=>span('digit-head',x)))
    for(const row of sample.rows){
      const {PipWidth,MidShaftWidth}=row.metrics
      if(!PipWidth)continue
      const ratio=attr(h('output','digit-ratio'),{'aria-label':zhLabel(row.label)+' PIP 与指干宽度比'})
      ratios.set(row.id,ratio)
      sections.append(span('digit-name',zhLabel(row.label)),field(PipWidth,zhLabel(row.label)+' PIP 宽度'),
        field(MidShaftWidth,zhLabel(row.label)+' 指干中段宽度'),ratio)
    }
    widths=div('digit-block digit-widths',titleRow('关节与指干宽度',span('digit-unit','mm')),sections,
      info('指干宽度在中间关节（PIP）至末端关节（DIP）的中点处测量。'))
  }
  const help=info('长度沿中立关节链测量至指尖。'+(hand?'指尖宽度':'宽度')+'和深度取最后关节至指尖中点处的横截面。引导线跟随当前姿势。')
  const fields=div('digit-bottom',div('split',csv,
    hand?button('双手',()=>ctx.focus('handPair'),'Hand','link'):button('双足',()=>{ctx.side='both';ctx.panel(true);ctx.focus('feet')},'Footprints','link')),help)
  function refresh(){
    if(ctx.tab!==area||ctx.sub!=='Measure')return
    const locked=isRigged(ctx.s),id=selected(ctx,area),rep=report(ctx,area,active(ctx))
    const picked=find(rep,id)
    if(!picked)return
    for(const metric of all(rep)){
      const item=controls.get(metric.id)
      item.classList.toggle('active',id===metric.id)
      if(metric.control){
        if(document.activeElement!==item)item.value=metric.mm==null?'':fmt(metric.mm,2)
        // Keep valid measurements focusable for inspection and guide selection.
        item.readOnly=locked
        item.classList.toggle('readonly',locked)
        item.disabled=metric.mm==null
      }else{
        item.textContent=fmt(metric.mm,2)
        if(metric.label&&item.closest('.digit-widths'))item.setAttribute('aria-label',item.title+', '+item.textContent+' mm')
      }
    }
    for(const row of rep.rows){
      const value=ratios.get(row.id)
      if(value)value.textContent=row.pipToShaft==null?'—':fmt(row.pipToShaft,2)+'×'
    }
    const compare=['left','right'].map(side=>find(report(ctx,area,side),id).mm)
    const which=rep.rows.find(r=>Object.values(r.metrics).includes(picked))
    const metricName=picked.label?zhLabel(picked.label):zhLabel(picked.control?.label??'')
    const label=which?zhLabel(which.label)+' '+(metricName||''):metricName
    const limited=compare.some(x=>x==null)
    const detail=which&&id.endsWith('Length')?div('digit-chain',...which.segments.map((n,i)=>div('',span('',i===which.segments.length-1?'远端':i===0?'近端':'中段'),h('b','',fmt(n,2))))):null
    summary.replaceChildren(titleRow(label,span('digit-unit','mm')),div('digit-pair',...[...compare,limited?null:compare[0]-compare[1]].map((n,i)=>
      div('',span('',i===0?'左侧':i===1?'右侧':'左 − 右'),h('b','',fmt(n,2))))))
    if(detail)summary.append(detail)
    body.textContent=locked?'绑定状态下测量值为只读。如需更改造型，请使用未绑定的副本。':
      limited?'无法测量完整横截面。':
      which&&!picked.control?(ctx.side==='both'?'网格读取左侧。':'')+'在“造型”中调整 PIP 宽度与指干宽度。':
      ctx.side==='both'?'网格读取左侧。新目标值会独立拟合两侧。':'仅编辑'+tSide(ctx.side)+'。'
  }
  root.append(header,group,second)
  if(widths)root.append(widths)
  root.append(summary,body)
  if(hand){
    const result=attr(h('output','digit-nail-result'),{'aria-live':'polite'})
    const check=button('检查指甲重叠',()=>{
      try{checkFingerNails(ctx.stage,result)}catch(error){ctx.error(error)}
    },'Scan','link')
    root.append(div('digit-bottom',check,
      info('检查当前姿势下双手凸起的指甲与皮肤及彼此之间是否重叠。跳过每片指甲所在的手指。'),result))
  }
  root.append(fields)
  ctx.watch(refresh)
  return root
}
