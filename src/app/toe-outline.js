import {digitControls,toes} from '../extremities/controls.js'
import {toeLine} from '../extremities/outline.js'
import {restoreKeys} from './reset.js'
import {attr,button,clamp,div,fmt,info,pressed,round,section,slider,span,tool} from './ui.js'
import './toe-outline.css'

const lengths=toes.map(toe=>digitControls.find(c=>c.id===toe+'Length'))
const keys=lengths.map(c=>c.id)
const groupZh={'Big toe':'大脚趾','Second toe':'第二趾','Third toe':'第三趾','Fourth toe':'第四趾','Little toe':'小趾'}
const zhGroup=s=>groupZh[s]??s
// Signed tip offsets in mm on a 55 mm reference hallux.
const patterns=[
  ['渐细',[0,-7,-16,-28,-44],'大脚趾领先，其后逐级下降'],
  ['第二趾领先',[0,4,-6,-19,-37],'第二趾前伸，中段两趾更长'],
  ['前端齐平',[0,0,-1,-15,-33],'前三趾尖端几乎齐平']
]
function read(digits,side,i){
  const v=digits[side]?.[keys[i]]??digits[keys[i]]
  return Number.isFinite(v)?clamp(v,lengths[i].min,lengths[i].max):0
}
const limit=(i,v)=>round(clamp(v,lengths[i].min,lengths[i].max),4)

// The line fixes four differences, leaving one common shift. Prefer the
// smallest average movement, within the available travel of all five toes.
function fitPattern(line,values,target){
  const scale=line[0].mmPerPercent/.55
  const moves=line.map(({lead},i)=>target[i]*scale-lead)
  const bounds=key=>line.map(({mmPerPercent},i)=>(lengths[i][key]-values[i])*mmPerPercent-moves[i])
  const low=Math.max(...bounds('min')),high=Math.min(...bounds('max'))
  const shift=low>high?(low+high)/2:clamp(-moves.reduce((a,b)=>a+b)/moves.length,low,high)
  return line.map(({mmPerPercent},i)=>limit(i,values[i]+(moves[i]+shift)/mmPerPercent))
}

export function toeOutline(ctx){
  const both=ctx.side==='both',side=both?'left':ctx.side
  const value=i=>read(ctx.s.digits,side,i)
  const measure=()=>toeLine(ctx.body,ctx.model,side)
  const chart=attr(div('toe-chart'),{role:'group','aria-label':'中立脚趾轮廓'})
  const guide=span('toe-guide')
  chart.append(guide)
  let line,selected=1,scale
  function put(d,i,v){
    const key=keys[i]
    if(both){
      delete d.left[key];delete d.right[key]
      if(v===0)delete d[key]
      else d[key]=v
    }else d[side][key]=v
  }
  function write(i,v,phase){
    ctx.edit(s=>put(s.digits,i,limit(i,v)),phase)
  }
  const presets=div('chip-grid toe-patterns',patterns.map(([label,target,tip])=>button(label,e=>{
    if(e.currentTarget.getAttribute('aria-pressed')==='true')return
    const values=fitPattern(line,keys.map((_,i)=>value(i)),target)
    ctx.edit(s=>values.forEach((v,i)=>put(s.digits,i,v)))
  },'','chip',tip)))
  const reset=tool('RotateCcw','重置所有脚趾长度',e=>{
    e.preventDefault()
    const base=ctx.origin.state.digits
    ctx.edit(({digits})=>{
      if(both){
        restoreKeys(digits,base,keys)
        for(const k of ['left','right'])restoreKeys(digits[k],base[k],keys)
      }else keys.forEach((_,i)=>put(digits,i,read(base,side,i)))
    })
  },'reset-section')

  const handles=lengths.map(({group,min,max},i)=>{
    const actual=span('toe-offset')
    const b=attr(button('',()=>select(i),'','toe-handle'),{
      'data-toe':toes[i],role:'slider','aria-label':zhGroup(group)+' 轮廓长度','aria-orientation':'vertical',
      'aria-valuemin':min,'aria-valuemax':max
    })
    b.append(span('toe-shape'),span('toe-point'),actual)
    chart.append(b)
    b.onfocus=()=>select(i)
    b.onkeydown=e=>{
      const step=(e.shiftKey?.1:.5)/line[i].mmPerPercent
      const delta={ArrowUp:step,ArrowRight:step,ArrowDown:-step,ArrowLeft:-step}[e.key]
      if(!delta&&!['Home','End'].includes(e.key))return
      e.preventDefault()
      write(i,delta?value(i)+delta:e.key==='Home'?min:max,'commit')
    }
    b.onpointerdown=e=>{
      if(e.button!==0||!e.isPrimary)return
      e.preventDefault()
      b.focus({preventScroll:true})
      select(i)
      const pxPerPercent=scale*line[i].mmPerPercent
      let last=e.clientY,position=value(i),changed=false
      b.setPointerCapture(e.pointerId)
      b.onpointermove=move=>{
        if(move.pointerId!==e.pointerId)return
        const dy=last-move.clientY
        if(!changed&&Math.abs(dy)<2)return
        last=move.clientY
        position=clamp(position+dy*(move.shiftKey?.1:1)/pxPerPercent,min,max)
        if(limit(i,position)===value(i))return
        changed=true
        write(i,position,'drag')
      }
      b.onlostpointercapture=()=>{
        b.onpointermove=b.onlostpointercapture=null
        if(changed)write(i,position,'end')
      }
    }
    return {b,actual}
  })

  // Measure the unposed outline so previewing curl never changes a target.
  ctx.watch(()=>{
    line=measure()
    const mixed=both&&keys.some((_,i)=>value(i)!==read(ctx.s.digits,'right',i))
    patterns.forEach(([,target],index)=>{
      const matches=line.every(({lead},i)=>Math.abs(lead-target[i]*line[0].mmPerPercent/.55)<.25)
      pressed(presets.children[index],!mixed&&matches)
    })
    const rest=line.map(({reach,mmPerPercent},i)=>reach-value(i)*mmPerPercent)
    const extent=key=>line.map(({mmPerPercent},i)=>rest[i]+lengths[i][key]*mmPerPercent)
    const front=Math.max(...extent('max')),back=Math.min(...extent('min'))
    scale=90/(front-back)
    handles.forEach(({b,actual},i)=>{
      const {lead,reach}=line[i],offset=(lead>=.05?'+':'')+fmt(Math.abs(lead)<.05?0:lead,1)
      const y=12+(front-reach)*scale
      b.style.setProperty('--tip',y+'px')
      if(i===0)guide.style.top=y+'px'
      actual.textContent=i?offset:'基准'
      const label=zhGroup(lengths[i].group)+' · '+fmt(value(i),1)+'%'+(i?' · 距大脚趾 '+offset+' mm':'')
      attr(b,{'aria-valuenow':value(i),'aria-valuetext':label,title:label+' · 垂直拖动，按 Shift 精调'})
    })
  })
  const field=slider(ctx,{label:zhGroup(lengths[selected].group)+' 趾尖',step:.1},
    ()=>selected?line[selected].lead:value(0),
    (v,phase)=>{
      const {lead,mmPerPercent}=line[selected]
      write(selected,selected?value(selected)+(v-lead)/mmPerPercent:v,phase)
    },{
      aria:'所选脚趾轮廓',unit:()=>selected?'mm':'%',
      bounds:()=>{
        const {min,max}=lengths[selected]
        if(!selected)return {min,max}
        const {lead,mmPerPercent}=line[selected]
        return {min:lead+(min-value(selected))*mmPerPercent,max:lead+(max-value(selected))*mmPerPercent}
      }
    })
  field.dataset.search='toe outline length big second third fourth little tip offset'
  handles[selected].b.classList.add('picked')
  function select(i){
    if(selected===i)return
    selected=i
    handles.forEach(({b},k)=>b.classList.toggle('picked',i===k))
    field.querySelector('label').textContent=i?zhGroup(lengths[i].group)+' 趾尖':'大脚趾长度'
    ctx.refresh()
  }
  const help=info('拖动各趾尖。数值以毫米为单位，相对于大脚趾。'+(both?' 显示左脚。':''))
  return section(ctx,'脚趾轮廓',[presets,chart,field,help],true,reset)
}
