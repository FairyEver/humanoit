import {createReferenceArmPoser,referenceArmPose,sideArmPoseAvailable} from './reference-arm-pose.js'
import {contourControls} from '../epic/contour.js'
import {proportions} from '../epic/proportions.js'
import {button,pressed,span,div,clamp,attr,h} from './ui.js'
import {drawingQuality} from './auto-align/drawing-quality.js'
import {edgeSamples,outlineRows} from './auto-align/outline.js'
import {fitProfile,profileControls,survey} from './auto-align/fit-profile.js'
import {supportFeet} from './auto-align/contact.js'
import {pinned} from './fit-targets.js'
import {gluteControls} from '../epic/glutes.js'
import {breastControls} from '../epic/breasts.js'
import {isRigged} from '../rig/schema.js'

const angleNames={Front:'正面',Side:'侧面',Back:'背面',Left:'左侧',Right:'右侧'}
const angleName=a=>angleNames[a]??a
const regionNames={'Upper arm':'上臂',Forearm:'前臂','Upper thigh':'大腿上部',Seat:'臀部',Waist:'腰部',Chest:'胸部',Shoulder:'肩部',Neck:'颈部',Arm:'手臂',Fingers:'手指',Legs:'腿部',Feet:'足部',Head:'头部',Pelvis:'骨盆'}
const regionName=r=>regionNames[r]??r
const color=e=>e.gap==null?'#adafb5':Math.abs(e.gap)<=4?'#51dfac':e.gap>0?'#ff695c':'#50bbff'
const percent=x=>Number.isFinite(x)?(100*x).toFixed(1)+'%':'—'
const signature=s=>JSON.stringify([s.detail,s.angles,s.targets,s.pose,s.fittedArms,s.translations,s.amount,s.custom,s.look.renderStyle,s.look.animeFace,s.look.shade,s.look.sideArmPose,s.head?.expression,s.digits,s.sourceRaw,s.correctives,s.blend])

function overlapTable(columns){
  const head=attr(h('th','','重叠度'),{scope:'col'})
  const headers=columns.map(c=>{
    const th=attr(h('th','',angleName(c.angle),c.pose&&span('',c.pose)),{scope:'col'})
    if(c.active)th.setAttribute('aria-current','true')
    return th
  })
  const rows=h('tbody')
  function add(label,value,cls='',part){
    const cells=columns.map(c=>{
      const cell=h('td','',percent(value(c)))
      if(part&&c.angle!=='Side')cell.title='左侧 '+percent(c['left'+part])+' · 右侧 '+percent(c['right'+part])
      return cell
    })
    rows.append(h('tr',cls,attr(h('th','',label),{scope:'row'}),cells))
  }
  if(columns.some(c=>Number.isFinite(c.before)))add('拟合前',c=>c.before)
  add('全身',c=>c.full,'outline-total')
  const bands=['头部','颈部','胸部','骨盆','腿部','足部']
  bands.forEach((name,i)=>add(name,c=>c.bands[i]))
  add('手部',c=>c.hand,'outline-crop','Hand')
  add('手指',c=>{
    if(c.angle==='Side')return c.fingers
    const sides=[c.leftFingers,c.rightFingers].filter(Number.isFinite)
    return sides.length?sides.reduce((a,b)=>a+b)/sides.length:null
  },'','Fingers')
  if(columns.some(c=>Number.isFinite(c.wrist)))add('手腕',c=>c.wrist)
  return attr(h('table','outline-quality',h('thead','',h('tr','',head,headers)),rows),
    {'aria-label':'按视图与区域统计的剪影重叠度'})
}

function limits(detail){
  const list=proportions.filter(p=>[p.min,p.max].includes(detail.proportions?.[p.id])).map(p=>p.label)
  for(const c of contourControls)if(c.id!=='backBlend'&&[c.min,c.max].includes(detail.localContours?.[c.id]))
    list.push(c.group+' · '+c.label)
  for(const [id,[label,min,max]] of Object.entries(survey)){
    if([min,max].includes(detail.survey?.[id]))list.push(label)
  }
  for(const [region,controls] of [['glutes',gluteControls],['breasts',breastControls]]){
    for(const c of controls)if(['left','right'].some(side=>[c.min,c.max].includes(detail[region]?.[side]?.[c.id])))
      list.push(({glutes:'臀部',breasts:'胸部'}[region]??region)+' '+c.label)
  }
  return list
}

export function referenceOutline(ctx,pairs,inspect){
  let views,rows,edges,preview,drag,project,refs,bodyKey,skipped,first,release,alternate,style,pose
  const toggle=button('轮廓',()=>views?clear():inspect(),'Activity','secondary small ref-auto','测量已对齐的照片，不更改体形')
  const status=span('outline-message'),summary=span('outline-summary')
  const accept=button('应用',apply,'Check','primary small')
  const reject=button('放弃',discard,'X','secondary small')
  const details=document.createElement('details')
  const title=document.createElement('summary')
  title.textContent='拟合详情'
  const info=attr(div('outline-info'),{tabindex:0,'aria-label':'拟合测量数据',role:'region'})
  details.append(title,info)
  let renderInfo
  function fillDetails(){
    if(!details.open||!renderInfo)return
    renderInfo()
    renderInfo=null
  }
  details.ontoggle=fillDetails
  const line=div('outline-toolbar',summary,details)
  const legend=div('outline-legend',...['匹配','偏外','偏内','不确定'].map((name,i)=>{
    const el=span('',name)
    el.style.setProperty('--dot',color({gap:[0,10,-10,null][i]}))
    return el
  }))
  const tuning=div('outline-tuning')
  const panel=div('outline-panel',line,div('outline-toolbar',legend,status,accept,reject),tuning)
  const referenceKey=()=>JSON.stringify(pairs.map(p=>p.item()))
  function clear(){
    release?.()
    release=pose=null
    views=rows=edges=drag=preview=project=first=null
    renderInfo=null
    details.open=false
    info.replaceChildren()
    tuning.replaceChildren()
    panel.hidden=true
    pressed(toggle,false)
    for(const pair of pairs){
      pair.outline?.replaceChildren()
      pair.painted=null
    }
  }
  clear()
  function show(next,results=[],skip=[],dispose){
    if(toggle.hidden){dispose?.();return}
    release?.()
    release=dispose
    style=styleKey()
    views=next;project=ctx.s;refs=referenceKey();skipped=skip
    first=results.find(r=>r.before)?.before
    info.scrollTop=0
    panel.hidden=false;pressed(toggle,true)
    update()
  }
  const styleKey=()=>[ctx.s.look.renderStyle,ctx.s.look.animeFace,ctx.s.look.shade,ctx.s.look.drawingFit].join('/')
  // A disabled but available pose can still be compared in Fit details.
  const sidePose=()=>sideArmPoseAvailable(ctx)?!!referenceArmPose(ctx.s):null
  function update(){
    alternate=sidePose()
    const side=views.find(v=>v.side&&v.usePose)
    if(side){
      if(alternate)pose??=createReferenceArmPoser(ctx.body)
      side.usePose(alternate?m=>pose(ctx.s,m):null)
    }
    rows=outlineRows(ctx.body,ctx.model,views)
    edges=edgeSamples(rows)
    bodyKey=signature(ctx.s)
    const scores=views.map(v=>v.score(ctx.model))
    const labels=views.map((v,i)=>angleName(v.angle)+(v===side&&alternate?'（按姿势）':'')+' '+(first?.[i]!=null?percent(first[i])+' → ':'')+percent(scores[i]))
    summary.textContent=labels.join('  ·  ')
    const blocked=ctx.body.controls.filter(c=>pinned(ctx.s,c.id)).map(c=>c.label)
    const bounds=limits(ctx.s.detail)
    const warnings=[...skipped]
    const drawings=views.some(v=>v.cuts)
    if(drawings){
      warnings.push('所有绘图使用同一个体形进行拟合。重叠的肢体可能遮挡边缘。')
      if(side&&alternate!=null)warnings.push(alternate?'侧面显示拟合的手臂与手指姿势。':'侧面显示共享姿势。')
      if(views.some(v=>v.camera?.animeFit))warnings.push('估算的相机角度会影响剪影得分。请使用参考图相机控件检查或重置。')
    }
    if(!views.some(v=>v.angle==='Side'))warnings.push('添加侧面以测量深度。')
    const rejected=views.reduce((sum,v)=>sum+v.rejected.length,0)
    if(rejected)warnings.push('已排除 '+rejected+' 个穿过其他身体区域的手臂截面。')
    if(!ctx.s.custom&&!drawings)warnings.push('启用 Humanoit 雕刻以调整身体轮廓。')
    if(views.length<2)warnings.push('仅检查了一个视图。')
    const pitch=views.map(v=>v.lens?.pitch??0)
    if(Math.max(...pitch)-Math.min(...pitch)>8)warnings.push('相机俯仰角差异超过 8°。塑形前请检查对齐。')
    if(bounds.length)warnings.push('已达上限 · '+bounds.join(', '))
    if(blocked.length)warnings.push('已固定 · '+blocked.join(', '))
    title.textContent='拟合详情'+(warnings.length?' ('+warnings.length+')':'')
    // Regional rasterization and hand tracing are intentionally lazy. A
    // closed panel can skip many updates and only measures the latest one.
    renderInfo=()=>{
      const notes=div('outline-notes',...views.map((v,i)=>{
        const sample=edges.filter(e=>e.view===v&&e.gap!=null)
        const gap=sample.length?(sample.reduce((a,e)=>a+Math.abs(e.gap),0)/sample.length).toFixed(1)+' mm':'未知'
        const camera=!drawings?'':v.camera?.animeFit?'已校准相机 · ':v.camera?'手动相机 · ':'原始相机 · '
        return div('',angleName(v.angle)+' · '+gap+' 平均间隙 · '+sample.length+' 条边 · '+camera+(v.lens?.ortho===false?v.lens.focal+' mm':'正交')+' · 俯仰 '+pitch[i]+'°')
      }))
      if(drawings){
        const columns=drawingQuality(ctx.body,views,ctx.model)
        columns.forEach((c,i)=>{c.before=first?.[i]})
        if(side&&alternate!=null){
          const i=views.indexOf(side)
          Object.assign(columns[i],{pose:'共享',active:!alternate})
          pose??=createReferenceArmPoser(ctx.body)
          const state=alternate?ctx.s:{...ctx.s,look:{...ctx.s.look,sideArmPose:true}}
          const [fitted]=drawingQuality(ctx.body,[side],pose(state,ctx.model))
          columns.splice(i+1,0,{...fitted,pose:'拟合',active:alternate})
        }
        notes.append(div('','重叠度是两个剪影交集与并集的比值。头部到足部按水平分段统计。'),
          div('','手部与手指得分使用局部裁剪。正面与背面取所测两侧的平均值。横线表示无测量结果。'))
        if(first)notes.append(div('','拟合前显示使用共享姿势时的原始全身重叠度。'))
        info.replaceChildren(overlapTable(columns),notes)
      }else info.replaceChildren(notes)
      notes.append(...warnings.map(s=>div('',s)),div('',drawings?'请在“手部”中检查手指间距与手掌深度。':'请在“体形 → 雕刻 → 标志点偏移”中检查手掌厚度。'),div('','间隙用于比较剪影。织物与隐藏边缘可能误导拟合。'))
    }
    fillDetails()
    discard()
  }
  function sync(enabled){
    toggle.hidden=!enabled||ctx.body.engine!=='epic'||ctx.fixed||isRigged(ctx.s)
    if(!views)return
    if(toggle.hidden||project!==ctx.s||referenceKey()!==refs||ctx.motion.active||style!==styleKey())return clear()
    if(!ctx.pending&&!ctx.loading&&(signature(ctx.s)!==bodyKey||alternate!==sidePose()))update()
  }
  function discard(){
    drag=preview=null
    tuning.replaceChildren()
    accept.hidden=reject.hidden=true
    legend.hidden=false
    status.textContent='拖动圆点以预览更改'
    ctx.stage.render()
  }
  function apply(){
    if(accept.disabled||!preview||ctx.loading||ctx.pending||ctx.s!==project||isRigged(ctx.s)||ctx.fixed||signature(ctx.s)!==bodyKey||referenceKey()!==refs)return clear()
    const detail=preview.detail
    ctx.edit(s=>{s.detail=detail},'commit',{panel:true})
    if(views&&bodyKey!==signature(ctx.s))update()
  }
  function paint(pair){
    if(!views||ctx.pending){if(pair.outline?.childElementCount)pair.outline.replaceChildren();return}
    const svg=pair.outline
    if(!svg)return
    const {unit,cx,floor}=pair
    const last=pair.painted
    if(!drag&&last&&svg.childElementCount&&last.edges===edges&&last.preview===preview&&
      last.unit===unit&&last.cx===cx&&last.floor===floor)return
    pair.painted=drag?null:{edges,preview,unit,cx,floor}
    const x=p=>(cx+p.x*unit).toFixed(1),y=p=>(floor-p.y*unit).toFixed(1)
    const items=[]
    for(const [i,e] of edges.entries()){
      if(e.view.key!==pair.key)continue
      const p=e.position,q=e.target,c=color(e)
      if(q)items.push('<path stroke="'+c+'" d="M'+x(p)+' '+y(p)+'L'+x(q)+' '+y(q)+'"/>')
      items.push('<circle data-index="'+i+'" cx="'+x(p)+'" cy="'+y(p)+'" r="3" fill="'+c+'"/>')
    }
    for(const e of preview?.edges??[]){
      if(e.view.key===pair.key&&e.gap!=null)items.push('<circle cx="'+x(e.position)+'" cy="'+y(e.position)+'" r="2" fill="white"/>')
    }
    if(drag?.pair===pair){
      const {axis,position:p}=drag.edge
      const q={x:p.x+drag.distance*axis.nx,y:p.y+drag.distance*axis.ny}
      items.push('<path stroke="white" stroke-width="2" d="M'+x(p)+' '+y(p)+'L'+x(q)+' '+y(q)+'"/>')
    }
    svg.innerHTML=items.join('')
  }
  // Deltas use the original control values, including independent left
  // and right baselines. A preview never enters history until Apply.
  function tune(edge,fit){
    const state=ctx.snapshot(),controls=profileControls(state,edges,edge)
    const before=views.map(v=>v.score(ctx.model))
    const support=supportFeet(ctx.body,ctx.model,views)
    const values=controls.params.map(p=>fit?.info.edits.find(e=>e.path===p.path)?.delta??0)
    const check=()=>{
      if(!views||project!==ctx.s||ctx.pending||ctx.loading)return
      const candidate=controls.change(values.map((d,i)=>d/controls.params[i].unit))
      try{
        const m=ctx.fitIdentity(false,candidate)
        const after=views.map(v=>v.score(m))
        const loss=views.filter((v,i)=>after[i]!=null&&after[i]<before[i]-.002)
        const invalid=!support.valid(m)||loss.length>0
        preview={detail:candidate.detail,edges:edgeSamples(outlineRows(ctx.body,m,views))}
        status.textContent=invalid?(loss.length?'检查 '+loss.map(v=>angleName(v.angle)).join(' 与 ')+' · 轮廓损失超过 0.2 分':'请检查足部接触'):
          regionName(edge.region)+' · 白色预览 · '+after.map((n,i)=>angleName(views[i].angle)+' '+percent(n)).join('  ')
        accept.disabled=invalid||!values.some(Boolean)
      }catch(error){
        accept.disabled=true
        ctx.error(error)
      }finally{ctx.draw()}
    }
    tuning.replaceChildren(...controls.params.map((c,i)=>{
      const input=attr(h('input'),{type:'range',min:c.min,max:c.max,step:c.step,'aria-label':c.label+' 调整'})
      const label=span('outline-delta')
      input.value=values[i]
      function read(){
        const v=values[i]=+input.value
        label.textContent=(v>0?'+':'')+v+c.suffix
        label.classList.toggle('at-limit',v===c.min||v===c.max)
      }
      read()
      input.oninput=()=>{read();accept.disabled=true}
      input.onchange=check
      return h('label','',span('',c.label),input,label)
    }))
    status.textContent=regionName(edge.region)+(fit?' · 白色预览 · 调整或应用':' · 调整滑块以预览')
    accept.hidden=reject.hidden=false
    accept.disabled=!fit
    preview=fit??{detail:state.detail,edges:[]}
    ctx.stage.render()
  }
  function bind(pair){
    const svg=pair.outline=document.createElementNS('http://www.w3.org/2000/svg','svg')
    svg.setAttribute('class','outline-layer')
    pair.top.append(svg)
    const hit=e=>edges?.[e.target.dataset.index]
    svg.onpointerdown=e=>{
      const edge=hit(e)
      if(!edge||e.button!==0||!e.isPrimary||ctx.pending||ctx.loading)return
      e.stopPropagation();e.preventDefault()
      if(preview)return
      if(edge.gap==null){status.textContent='边缘不确定 · 请检查照片覆盖范围与相机';return}
      const controls=profileControls(ctx.s,edges,edge)
      const names=controls.params.map(p=>p.label)
      legend.hidden=true
      status.textContent=regionName(edge.region)+' · '+Math.abs(edge.gap).toFixed(1)+' mm '+(edge.gap<0?'偏内':'偏外')+' · '+names.join(', ')
      if(!names.length){
        status.textContent=regionName(edge.region)+(ctx.s.custom?' · 此处没有受支持的调整项。请检查侧面覆盖范围与控制限制。':' · 启用“体形 → 雕刻”以调整此区域。')
        return
      }
      svg.setPointerCapture(e.pointerId)
      drag={edge,pair,x:e.clientX,y:e.clientY,distance:0}
    }
    svg.onpointermove=e=>{
      if(drag?.pair!==pair||!svg.hasPointerCapture(e.pointerId))return
      const {nx,ny}=drag.edge.axis
      drag.distance=clamp(((e.clientX-drag.x)*nx-(e.clientY-drag.y)*ny)/pair.unit,-.035,.035)
      paint(pair)
    }
    svg.onpointercancel=()=>{if(drag)discard()}
    svg.onpointerup=async e=>{
      if(drag?.pair!==pair||!svg.hasPointerCapture(e.pointerId))return
      const {edge,distance}=drag
      drag=null
      if(Math.abs(distance)<.001)return tune(edge)
      const source=views
      const result=await ctx.task('正在跨视图检查'+regionName(edge.region)+'…',async()=>{
        const state=ctx.snapshot(),support=supportFeet(ctx.body,ctx.model,source)
        const baseline=source.map(v=>v.score(ctx.model))
        try{
          await new Promise(r=>setTimeout(r,0))
          const fit=await fitProfile(ctx,state,source,baseline,support,()=>{},{...edge,distance,rows})
          if(!fit)return
          const m=ctx.fitIdentity(false,fit.state)
          return {detail:fit.state.detail,edges:edgeSamples(outlineRows(ctx.body,m,source)),info:fit.info}
        }finally{ctx.draw()}
      })
      if(source!==views)return
      tune(edge,result)
      if(!result)status.textContent='无安全更改 · 请尝试更小的调整'
    }
  }
  for(const p of pairs)bind(p)
  return {toggle,panel,clear,sync,show,paint,escape(){
    if(!views)return false
    if(preview||drag)discard()
    else clear()
    return true
  }}
}
