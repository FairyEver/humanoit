import {attr,button,div,h,icon,pressed,select,span,tool} from '../../app/ui.js'
import {links,rf,library} from './geometry.js'
import {measureHead,solveBalance} from './solver.js'
import {fitRF,fitSteps,rfFrame,extra,groups} from './rf.js'
import {browSamples} from './brows.js'
import {drawGuide} from './overlay.js'
import './panel.css'

const key='forma.balance.reference.1'
const modeNames={Off:'关闭',Guides:'参考线',Auto:'自动'}
function saved(){
  try{
    const v=JSON.parse(localStorage.getItem(key))
    if(links.every(({key:k})=>Number.isFinite(v?.[k])&&v[k]>.05&&v[k]<1.3))return v
  }catch{}
}
const percent=x=>(100*x).toFixed(1)
const row=(...items)=>div('bal-line',...items)
export function faceBalance({rig,data,current,look=()=>({}),paint,apply,preview,front}){
  const root=div('face-balance')
  const enabled=new Set([...links.map(x=>x.key),...extra.filter(k=>k!=='brows'&&k!=='thickness')])
  const refs={mask:rf,library,saved:saved()}
  let mode='Off',source='mask',opacity=78,strength=100,visible=true,holding=null
  let job,frame,baseline,actual,frozen,fit,live=false,proposal,preset,showErrors=false
  const alignment={scale:100,offset:0,lift:0}
  let lastKey,ratios,previewRatios,stencil=true,solution,viewOK=true
  const trigger=button('面部平衡',()=>setMode(mode==='Off'?'Guides':'Off'),'VenetianMask','balance-trigger')
  const body=div('bal-body')
  const note=attr(div('bal-note'),{role:'status'})
  const warning=div('bal-warning','请返回正面视图以查看面罩。')
  const instructions=div('bal-info')
  const help=h('details','bal-help',h('summary','','如何查看参考线'),
    h('p','','蓝点跟随可见面部，金色刻度标记参考位置。RF 图使用固定比例，拟合前请先对齐。间隙线连接标志点与目标位置。拟合使用中性头部，并保留你的特征点编辑。眉形拟合毛带；眉毛粗细调整上下缘之间的距离。颜色与密度保持不变。'),
    h('p','','测量基于中性头部。宽度使用颧骨跨度，高度从眼线到下巴。眼中心由内外眼角确定。微笑或透视可能使可见点发生偏移。'),
    h('p','','工作室均值来自八张本地脸型。两种模板都不预测吸引力。可编辑目标数值创建自己的目标。保存会在当前浏览器中存储一组比例。'))
  const triggerState=span('bal-state')
  trigger.append(triggerState)
  root.append(trigger,body)
  const modes=['Off','Guides','Auto'].map(name=>{const b=button(modeNames[name],()=>setMode(name));b.dataset.mode=name;return b})
  const show=tool('Eye','显示或隐藏参考线',()=>{visible=!visible;refresh();paint()})
  const mask=button('RF 面罩',()=>{stencil=!stencil;refresh();paint()},'VenetianMask')
  const reference=select('平衡参考',[],'',v=>{
    if(v==='snapshot')refs.snapshot={...read()}
    source=v;stencil=v==='mask';reset()
  })
  const selector=reference.querySelector('select')
  function options(){
    selector.replaceChildren(...Object.entries({mask:'RF 面罩',library:'工作室均值',snapshot:'采集当前面部',saved:'已保存比例',custom:'自定义比例'})
      .filter(([id])=>id==='snapshot'||refs[id]).map(([id,label])=>new Option(id==='snapshot'&&source==='snapshot'?'已采集面部':label,id)))
    selector.value=source
  }
  function read(){
    const head=current(),style=look(),id=JSON.stringify([head,style.frame,style.browLength,style.browSoftness,style.browDensity])
    if(lastKey!==id){
      const m=measureHead(rig,data,head)
      ratios=m.ratios;actual=m.p
      if(!frame||preset!==head.preset){
        baseline=m.p;frozen=null;preset=head.preset
        frame=rfFrame(baseline,rig.mirrorVertex,alignment)
      }
      fit=null;job=null
      if(live){live=false;previewRatios=null;proposal=null;preview(null)}
      lastKey=id;solution=null;note.textContent=''
    }
    return ratios
  }
  function reset(message='',keepTrial=false){
    if(!keepTrial)trial=0
    end();fit=null
    solution=null
    options();refresh();paint()
    note.textContent=message
  }
  function setMode(v){
    end();mode=v;visible=true
    if(mode!=='Off')read()
    reset()
    if(mode!=='Off'&&!viewOK)front()
  }
  function range(label,value,onchange){
    const input=attr(h('input'),{type:'range',min:0,max:100,step:1,'aria-label':'平衡 '+label})
    const out=h('output')
    input.value=value;out.textContent=value+'%'
    input.oninput=()=>{out.textContent=input.value+'%';onchange(+input.value)}
    return h('label','bal-slider',label,input,out)
  }
  const lock=button('锁定轮廓',()=>{
    if(enabled.has('outline'))enabled.delete('outline')
    else enabled.add('outline')
    reset()
  },'LockKeyhole','','未锁定时，编辑关联特征可能会改变脸宽或下巴长度。')
  const table=div('bal-table'),measurement=span('','当前')
  table.append(span('','调整'),span('','比例关系'),measurement,span('','目标 %'))
  const fields=links.map(({key,name})=>{
    const input=attr(h('input'),{type:'checkbox','aria-label':'调整'+name})
    input.checked=enabled.has(key)
    input.onchange=()=>{if(input.checked)enabled.add(key);else enabled.delete(key);reset()}
    const label=h('label','',name)
    label.onclick=()=>input.click()
    const value=h('output')
    const target=attr(h('input'),{type:'number',min:6,max:125,step:.1,'aria-label':name+' 目标百分比'})
    target.onchange=()=>{
      const n=target.valueAsNumber
      if(n>=6&&n<=125){
        refs.custom={...refs[source],[key]:n/100}
        source='custom';stencil=false
      }
      target.value=percent(refs[source][key])
      reset()
    }
    target.onkeydown=e=>{if(e.key==='Enter')target.blur()}
    table.append(input,label,value,target)
    return {key,value,target,input}
  })
  const capture=tool('Focus','采集当前比例',()=>{
    refs.snapshot={...read()};source='snapshot';stencil=false;reset('已采集此中性脸型。')
  })
  const store=tool('Save','在浏览器中保存目标比例',()=>{
    try{
      localStorage.setItem(key,JSON.stringify(refs[source]))
      refs.saved={...refs[source]};reset('目标已保存到此浏览器。')
    }catch{note.textContent='浏览器存储不可用。'}
  })
  function solve(before,driver){
    return solveBalance({rig,data,head:current(),target:refs[source],enabled,strength,before,driver})
  }
  function suggestion(){
    read()
    if(source==='mask'){
      fit??=fitRF({rig,data,head:current(),enabled,frame,look:look()})
      const q=fit?.at(strength)
      if(!q){
        note.textContent=fit?'预览被固定点或三角面检查阻止。请尝试降低强度。':'请先选择特征。'
        return null
      }
      const limits=fit.changes.filter(c=>c.limit).length
      note.textContent=fit.changes.length+' 个滑块 · '+(fit.history.length-1)+' 轮'+
        (limits?' · '+limits+' 项达极限':'')+(fit.blocked?' · 受安全限制':'')
      changeList.replaceChildren(...fit.changes.map(c=>div('bal-change',span('',c.label),span('',(c.delta>0?'+':'')+Number((c.delta*strength/100).toFixed(2))))))
      return q
    }
    solution??=solve()
    note.textContent=solution.message
    return Object.keys(solution.values).length?{head:merge(solution.values),ratios:solution.ratios}:null
  }
  function merge(values){
    const head=current()
    return {...head,values:{...head.values,...values}}
  }
  function end(){
    if(job){job=null;note.textContent='';refresh()}
    if(!holding&&!live)return
    window.removeEventListener('blur',end)
    if(holding)pressed(holding,false)
    holding=null;live=false;proposal=null
    previewRatios=null
    refresh()
    preview(null)
  }
  function display(q){
    proposal=q
    previewRatios=q.ratios
    refresh()
    preview(q.head)
  }
  function previewButton(label,propose){
    const b=button(label,null,'Eye','bal-hold')
    function begin(){
      if(holding)return
      if(live)return
      const q=propose()
      if(!q)return
      holding=b;pressed(b,true)
      window.addEventListener('blur',end,{once:true})
      if(b===hold)display(q)
      else preview(merge(q))
    }
    const release=()=>{if(holding===b)end()}
    b.onpointerdown=e=>{if(e.button===0){b.setPointerCapture(e.pointerId);begin()}}
    b.onlostpointercapture=b.onpointercancel=b.onblur=release
    b.onkeydown=e=>{if([' ','Enter'].includes(e.key)){e.preventDefault();begin()}}
    b.onkeyup=release
    return b
  }
  const hold=previewButton('按住预览',suggestion)
  // A local coordinate search. Each choice updates the target, never the
  // character. Repeated passes halve the interval to refine a preference.
  let trial=0,sign=1
  const trialTitle=div('bal-info')
  function round(){
    const rows=links.filter(x=>enabled.has(x.key))
    if(!rows.length)return
    const item=rows[trial%rows.length]
    const pass=Math.floor(trial/rows.length)
    return {...item,pass,amount:Math.max(.003,(item.vertical ? .015 : .021)*.5**pass)}
  }
  function variation(side){
    const item=round()
    if(!item)return
    const {key,amount}=item
    const goal={...refs[source]}
    goal[key]=Math.max(.06,Math.min(1.25,goal[key]+side*sign*amount))
    return goal
  }
  function prefer(side){
    if(side){
      refs.custom=variation(side)
      source='custom';stencil=false
    }
    sign=Math.random()<.5?-1:1
    trial++
    reset(side?'目标已更新。准备好后即可应用。':'',true)
  }
  const trials=div('bal-actions')
  const choices=div('bal-actions')
  for(const [name,side] of [['A',-1],['B',1]]){
    trials.append(previewButton('按住 '+name,()=>{
      const result=solveBalance({rig,data,head:current(),target:variation(side),enabled,strength})
      note.textContent=Object.keys(result.values).length?'':result.message
      return result.values
    }))
    choices.append(button('选择 '+name,()=>prefer(side)))
  }
  choices.append(button('跳过',()=>prefer(0)))
  const tune=h('details','bal-help bal-tune',h('summary','','比较变化'),
    div('bal-stack',div('bal-info','按住各个选项以比较它们对目标产生的变化。选择最喜欢的选项或跳过。每一轮的变化幅度都会更小。'),
      trialTitle,trials,choices))
  const accept=button('应用平衡',()=>{
    const q=proposal??suggestion(),message=note.textContent
    end()
    if(q&&strength){
      apply(q.head);refresh();note.textContent=message
    }
  },'Check','primary')
  const optimize=button('拟合 RF',()=>{
    if(live||job){end();return}
    read()
    const finish=()=>{
      const q=suggestion()
      if(q){live=true;display(q)}
    }
    if(fit){finish();return}
    const task=job=fitSteps({rig,data,head:structuredClone(current()),enabled:new Set(enabled),frame,look:look()})
    refresh()
    note.textContent='正在测量控件…'
    function run(){
      if(task!==job)return
      try{
        const start=performance.now()
        do{
          const {value,done}=task.next()
          if(done){
            job=null;fit=value;refresh()
            if(value)finish()
            else note.textContent='这些特征没有可用的滑块。'
            return
          }
          note.textContent='拟合 RF · 第 '+(value+1)+' 轮'
        }while(performance.now()-start<24)
        requestAnimationFrame(run)
      }catch(e){
        job=null;refresh();note.textContent=e.message
      }
    }
    requestAnimationFrame(run)
  },'ScanFace','primary')
  const actions=div('bal-actions',optimize,hold,accept)
  const changeList=div('bal-changes')
  const changes=h('details','bal-help',h('summary','','滑块变化'),changeList)
  const features=div('bal-features')
  const checks=new Map(fields.map(({key,input})=>[key,input]))
  for(const key of extra){
    const input=attr(h('input'),{type:'checkbox','aria-label':'调整'+groups[key][0]})
    input.checked=enabled.has(key)
    input.onchange=()=>{if(input.checked)enabled.add(key);else enabled.delete(key);reset()}
    checks.set(key,input)
    features.append(h('label','',input,groups[key][0]))
  }
  const chooseFeatures=keys=>{
    for(const [key,input] of checks){
      input.checked=keys.includes(key)
      if(input.checked)enabled.add(key)
      else enabled.delete(key)
    }
    reset()
  }
  const scope=div('bal-actions',
    button('全部特征',()=>chooseFeatures(Object.keys(groups))),
    button('仅眉毛',()=>chooseFeatures(['brows','thickness'])),
    button('清除',()=>chooseFeatures([])))
  const errors=button('显示间隙',()=>{showErrors=!showErrors;pressed(errors,showErrors);paint()})
  const align=h('details','bal-help',h('summary','','面罩对齐'),div('bal-stack'))
  for(const [key,label,min,max,step,unit] of [['scale','缩放',90,110,.5,'%'],['offset','右移',-8,8,.25,' mm'],['lift','上移',-8,8,.25,' mm']]){
    const input=attr(h('input'),{type:'range',min,max,step,'aria-label':'面罩 '+label})
    const out=h('output')
    const sync=()=>{input.value=alignment[key];out.textContent=alignment[key]+unit}
    sync()
    input.oninput=()=>{
      alignment[key]=+input.value;sync()
      frame=rfFrame(baseline,rig.mirrorVertex,alignment)
      reset()
    }
    align.lastChild.append(h('label','bal-slider',label,input,out))
  }
  const recenter=button('居中',()=>{
    end()
    Object.assign(alignment,{scale:100,offset:0,lift:0})
    for(const input of align.querySelectorAll('input')){
      input.value=input.min==='90'?100:0
      input.nextSibling.textContent=input.min==='90'?'100%':'0 mm'
    }
    frame=null;lastKey=null;reset()
  })
  align.lastChild.append(row(recenter,errors))
  const strengthRow=range('强度',strength,v=>{
    strength=v;solution=null;note.textContent=''
    if(live){
      const q=suggestion()
      if(q)display(q)
      else end()
    }
    refresh()
  })
  body.append(row(div('bal-mode',modes),tool('ScanFace','正面视图',front),show),
    row(reference,capture,store),row(mask,lock),
    range('不透明度',opacity,v=>{opacity=v;paint()}),align,strengthRow,
    warning,actions,instructions,note,changes,scope,features,table,tune,help)
  function refresh(){
    triggerState.textContent=modeNames[mode]
    pressed(trigger,mode!=='Off');trigger.setAttribute('aria-expanded',String(mode!=='Off'))
    body.hidden=mode==='Off'
    if(body.hidden)return
    const authored=read(),r=previewRatios??authored
    const rfMode=source==='mask'
    optimize.hidden=scope.hidden=features.hidden=align.hidden=!rfMode
    lock.hidden=mode!=='Auto'
    if(optimize.lastChild.textContent!==(live||job?'取消':'拟合 RF'))optimize.lastChild.textContent=live||job?'取消':'拟合 RF'
    hold.disabled=live
    changes.hidden=!rfMode||!fit||!fit.changes.length
    strengthRow.firstChild.textContent=live?'混合':'强度'
    strengthRow.querySelector('input').setAttribute('aria-label',live?'平衡混合':'平衡强度')
    measurement.textContent=previewRatios?'预览':'当前'
    modes.forEach(b=>pressed(b,b.dataset.mode===mode))
    pressed(show,visible);pressed(mask,stencil)
    const locked=!enabled.has('outline')
    pressed(lock,locked)
    lock.replaceChildren(icon(locked?'LockKeyhole':'LockKeyholeOpen',14),locked?'轮廓已锁定':'轮廓自由')
    warning.hidden=viewOK||!visible
    for(const {key,value,target} of fields){
      value.textContent=r?percent(r[key])+'%':'—'
      if(document.activeElement!==target)target.value=percent(refs[source][key])
    }
    instructions.textContent=mode==='Auto'?'自动模式会在松开滑块时联动六项比例。完整面罩请使用“拟合 RF”。':'仅显示参考线。应用前请先预览已勾选的调整。'
    if(rfMode&&proposal){
      instructions.textContent='RMS 间隙 '+fit.initial.toFixed(2)+' → '+proposal.rms.toFixed(2)+' mm · 最大间隙 '+proposal.worst.toLowerCase()+' '+proposal.gap.toFixed(2)+' mm'
      if(proposal.browRms!=null)instructions.textContent+=' · 眉毛 '+fit.browInitial.toFixed(2)+' → '+proposal.browRms.toFixed(2)+' mm'
    }else if(previewRatios){
      const gap=({key})=>Math.abs(r[key]-refs[source][key])*100
      const worst=links.filter(x=>enabled.has(x.key)).sort((a,b)=>gap(b)-gap(a))[0]
      if(worst)instructions.textContent=gap(worst)<.01?'所有已勾选测量与目标的偏差均在 0.01 个百分点以内。':
        '与目标差距最大的是'+worst.name.toLowerCase()+'，为 '+gap(worst).toFixed(2)+' 个百分点。'
    }
    const item=round()
    trialTitle.textContent=item?item.name+' · 第 '+(item.pass+1)+' 轮':'请勾选一个比例关系以进行比较。'
    const canFit=!!r&&(!!item||rfMode&&extra.some(k=>enabled.has(k)))
    hold.disabled=!!job||live||!canFit||!strength
    optimize.disabled=!live&&!canFit
    accept.disabled=!!job||!canFit||!strength||!!(live&&!fit?.changes.length)
    tune.hidden=live||!!job
    if(rfMode&&!previewRatios&&mode!=='Auto')instructions.textContent='拟合 RF 会预览已勾选的特征。先混合，再应用或取消。'
    for(const b of [...trials.children,...choices.children])b.disabled=!r||!item||!strength
  }
  function overlay(point,positions){
    if(mode==='Off'||!visible||(holding&&holding!==hold))return ''
    if(positions&&!frozen)frozen=positions.slice(0,baseline.length)
    const brows=showErrors&&source==='mask'&&(enabled.has('brows')||enabled.has('thickness'))?
      proposal?.brows??browSamples(data,look(),current(),actual,frame):[]
    const svg=drawGuide(point,rig.mirrorVertex,{projectBase:id=>point(id,frozen??undefined),target:refs[source],enabled,opacity,mask:stencil,
      frame:source==='mask'?frame:null,baseline,showErrors,brows})
    viewOK=!!svg;warning.hidden=viewOK
    return svg
  }
  function follow(before,driver){
    if(mode!=='Auto'||!before)return false
    const result=solve(before,driver)
    if(Object.keys(result.values).length)Object.assign(current().values??={},result.values)
    refresh();note.textContent=result.message
    return !!Object.keys(result.values).length
  }
  options();refresh()
  return {root,refresh,overlay,follow,cancel:end,open:()=>setMode('Guides'),get active(){return mode!=='Off'},get auto(){return mode==='Auto'}}
}
