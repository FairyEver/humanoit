import {contourGroups} from '../epic/contour.js'
import {proportions,editProportions} from '../epic/proportions.js'
import {isRigged} from '../rig/modes.js'
import {sculptOffsets} from './sculpt-offsets.js'
export {sculptOffsets}
import {pinned,estimated,forgetEstimate,fitBounds} from './fit-targets.js'
import {profileOffsets} from '../survey/profile.js'
import {neckSections} from '../survey/neck.js'
import {torsoPanel} from './breast-panel.js'
import {applyPetiteFit} from '../survey/petite-fit.js'
import {bodyPreset} from './studio-presets.js'
import {rangeDialog} from './range-report.js'
import {bodyDelta} from './body-delta.js'
import {nativeBlendPanel} from './blend.js'
import {surfaceControls} from '../survey/surface.js'
import {sectionLabel} from './section-editor.js'
import {legacyDetail} from '../survey/legacy.js'
import {div,span,h,attr,icon,button,tool,select,toggle,choose,info,note,titleRow,section,groupBy,slider,component,row,pressed,fmt,clamp,round} from './ui.js'
import {localControls} from '../epic/sculpt.js'
import {surveyReport} from '../survey/index.js'
import {labelOf} from './storage.js'
import {designControls,identityBase} from '../epic/design.js'

// Relative to the measured design, with the same bilateral mapping used
// for studio presets. Keep the edited prior independent of active pins.
function regionalIdentity(ctx){
  const {native,presets,rawNames}=ctx.body,key=ctx.s.preset
  const controls=native.identityNames.filter(k=>k.startsWith('local_'))
  const regions=[...new Set(controls.map(k=>k.slice(6,k.lastIndexOf('_'))))]
  const region=regions.includes(ctx.identityRegion)?ctx.identityRegion:'spine_03'
  const selectRegion=select('身份区域',regions.map(k=>[k,k.replace(/_l$/,'').replaceAll('_',' ')]),region,k=>{
    ctx.identityRegion=k
    ctx.open.set([ctx.tab,ctx.sub,"","区域身份"].join("."),true)
    ctx.panel(true)
  })
  const defaults=designControls[key]??{}
  let original
  const measured=()=>identityBase(native,presets,key)
  const rows=controls.filter(k=>k.startsWith('local_'+region+'_')).map((k,i)=>{
    const index=rawNames.indexOf(k)
    const read=(s=ctx.s)=>s.sourceRaw?s.sourceRaw[index]-measured()[index]:defaults[k]??0
    const set=(v,phase)=>ctx.edit(s=>{
      original??=native.identityControls(measured(),defaults)
      const next=native.identityControls(s.sourceRaw??original,{[k]:v-read()})
      s.sourceRaw=Array.from(next)
      s.prior=null
    },phase,{measure:true,resetFit:true})
    return slider(ctx,{label:'模式 '+(i+1),min:-3,max:3,step:.01},read,set,
      {tip:k,aria:k,places:3,saved:read})
  })
  return section(ctx,'区域身份',[info('Creator 局部形态模式的高级 Humanoit 控制项。±3 的编辑区间为工作室内设定。成对肢体同步变化。'),selectRegion,...rows])
}

function contourPanel(ctx){
  const groups=Object.keys(contourGroups)
  const selected=ctx.contourRegion??groups[0]
  const location=select('轮廓截面',groups,selected,key=>{
    ctx.contourRegion=key
    ctx.open.set([ctx.tab,ctx.sub,'','局部轮廓'].join('.'),true)
    ctx.panel(true)
  })
  const rows=contourGroups[selected].map(field=>{
    const read=s=>s.detail.localContours?.[field.id]??0
    return slider(ctx,field,()=>read(ctx.s),(value,phase)=>ctx.edit(s=>{
      (s.detail.localContours??={})[field.id]=value
    },phase),{saved:read,aria:selected+' '+field.label})
  })
  const clear=button('重置截面',()=>ctx.edit(s=>{
    if(s.detail.localContours)for(const {id} of contourGroups[selected])delete s.detail.localContours[id]
  },'commit',{panel:true}),'RotateCcw','secondary fill')
  return section(ctx,'局部轮廓',[location,...rows,clear,
    info('体表曲面在身体两侧的截面之间过渡。正值会延伸所选边缘。')])
}

function shapeControls(ctx){
  const panel=div('pad')
  const controls=proportions.map(field=>{
    const read=s=>s.detail.proportions?.[field.id]??0
    return slider(ctx,field,()=>read(ctx.s),(value,phase)=>ctx.edit(s=>{
      editProportions(s.detail)[field.id]=value
    },phase),{saved:read,aria:'比例 '+field.label})
  })
  const {proportions:values,proportionVersion}=ctx.s.detail
  if(!isRigged(ctx.s)&&!proportionVersion&&values&&Object.keys(values).length){
    controls.unshift(button('分离手部与臀部',()=>ctx.edit(s=>{
      s.detail.proportionVersion=2
    },'commit',{panel:true}),'','secondary fill'),
    info('此适配使用原始手臂映射。分离后可能会移动手指和臀部。撤销可恢复原始适配。'))
  }
  controls.unshift(button('重置比例',()=>ctx.edit(s=>{
    delete s.detail.proportions
    delete s.detail.proportionVersion
    delete s.detail.localContours
  },'commit',{panel:true}),'RotateCcw','secondary fill'))
  panel.append(section(ctx,'比例',controls),contourPanel(ctx))
  return panel
}

function muscleControl(ctx){
  const read=(s=ctx.s)=>s.detail.muscleDefinition??0
  const write=(value,phase)=>ctx.edit(s=>{
    if(value)s.detail.muscleDefinition=value
    else delete s.detail.muscleDefinition
  },phase,{definition:true})
  const amount=slider(ctx,{id:'muscleDefinition',label:'肌肉清晰度',min:0,max:100,step:1,unit:'%'},read,write,{
    saved:read,tip:'将局部轮廓传递至腹部、手臂和腿部。设为 0 则保持原始体形。'
  })
  return section(ctx,'肌肉定义',[amount],true)
}
function rangeTools(ctx){
  return div('range-settings',
    button('身体范围',()=>ctx.preferences('ranges'),'Settings','secondary fill'),
    button('查看目标范围',()=>rangeDialog(ctx),'Ruler','secondary fill'),
    bodyDelta(ctx),
    button('身体重置为中性',()=>ctx.resetParametricBody(),'RotateCcw','secondary fill','使用 Creator 中性身体，并保留当前面部、外观和姿势'))
}
const unitFactor={cm:1,mm:10,in:1/2.54}
function pinSet(ctx,ids,active){
  const m=ctx.model,values=m.creatorValues||m.values
  ctx.edit(s=>{
    for(const id of ids){
      forgetEstimate(s,id)
      if(active)s.targets[id]??=values[id]
      else delete s.targets[id]
    }
  },'commit',{measure:true})
}
function param(ctx,c){
  const k=c.id,epic=ctx.s.engine==='epic'
  const read=()=>ctx.s.targets[k]??(ctx.model.creatorValues||ctx.model.values)[k]
  const locked=()=>pinned(ctx.s,k)
  const factor=()=>c.metric?unitFactor[ctx.units]:1
  const suffix=()=>c.metric?ctx.units:''
  const target=s=>s.targets[k]
  const restore=base=>ctx.edit(s=>{
    forgetEstimate(s,k)
    if(estimated(base,k))(s.fitTargets??={})[k]=target(base)
    if(target(base)==null)delete s.targets[k]
    else s.targets[k]=target(base)
    // Reuse the precise native solve only if all other constraints match.
    const same=(!Number.isFinite(s.targets[27])||!!s.ranges.creatorFit===!!base.ranges?.creatorFit)&&
      ['preset','prior','sourceRaw','targets','layers','blend'].every(key=>JSON.stringify(s[key])===JSON.stringify(base[key]))
    s.solved=same?base.solved?.slice()??null:null
  },'commit',{range:true})
  const pin=epic&&!c.diagnostic?tool('Pin','固定 '+c.label,()=>pinSet(ctx,[k],!locked()),'pin'):null
  const value=()=>ctx.model.values[k]
  const measured=()=>(ctx.model.creatorValues||ctx.model.values)[k]
  const title=()=>{
    const range=epic?ctx.bounds[k]:c
    const format=v=>fmt(v*factor(),2)+' '+suffix()
    let txt=c.label+' · '+format(measured())
    if(!c.diagnostic)txt+='\n'+format(range.min)+' – '+format(range.max)
    if(epic&&Math.abs(measured()-value())>.005)txt+='\n含雕刻  '+format(value())
    return txt
  }
  // Keep the starting value reachable for the entire gesture, even when
  // a preset falls outside the current Creator range.
  let start
  const set=(x,phase)=>{
    if(phase==='drag')start??=read()
    else start=undefined
    ctx.edit(s=>{forgetEstimate(s,k);s.targets[k]=x},phase,{measure:true,measurementId:k})
  }
  const el=slider(ctx,c,read,set,{
    inspect:{measured:value,pin:pin?on=>pinSet(ctx,[k],on):null,valid:()=>c.diagnostic||!ctx.fixed},
    pin,pinned:locked,readonly:c.diagnostic,places:epic?2:0,ends:epic&&ctx.showEnds,
    continuous:epic,saved:target,current:target,restore,unit:suffix,factor,title,
    bounds:()=>epic?fitBounds(ctx.pending?start??read():read(),ctx.bounds[k]):c,
    actual:()=>estimated(ctx.s,k)?'自动':epic&&locked()?fmt(measured()*factor(),2)+' 实际':'',
    hover:epic?on=>ctx.hoverTape(on?k:null):null
  })
  if(epic&&c.metric){
    const adjusted=span('sculpt-reading')
    el.append(adjusted)
    ctx.watch(()=>{
      adjusted.textContent=(ctx.s.custom||ctx.s.detail.breasts||ctx.s.detail.glutes)&&Math.abs(value()-measured())>.03?'含雕刻 '+fmt(value()*factor(),2)+' '+suffix():''
    })
  }
  return el
}
function fatFit(ctx){
  const creator=ctx.s.ranges.creatorFit===true
  const change=id=>{
    if(creator===(id==='creator'))return
    const pinned=Number.isFinite(ctx.s.targets[27])
    ctx.edit(s=>{
      s.ranges.creatorFit=id==='creator'
      // Changing a preference alone must not refit an existing solution.
      if(!pinned)s.solved=Array.from(ctx.model.raw)
    },'commit',{measure:pinned,resetFit:true,scene:pinned,panel:true})
  }
  return div('fat-fit',
    row('脂肪分布适配',choose('脂肪分布适配',[['stable','稳定'],['creator','Creator']],creator?'creator':'stable',change)),
    info(creator?'MetaHuman 全局适配可能会改变骨骼比例。':'Humanoit 在体积变化时保持骨骼不变。'))
}
const groupLabels={Global:'整体','Upper Torso':'上身','Lower Torso':'下身',Neck:'颈部',Arms:'手臂',Legs:'腿部',Diagnostics:'诊断数据'}
const groupLabel=group=>groupLabels[group]??group
export function bodyParams(ctx){
  const epic=ctx.s.engine==='epic'
  const clear=button('清除固定',()=>ctx.edit(s=>{for(const id in s.targets)if(pinned(s,id))delete s.targets[id]},'commit',{measure:true,resetFit:!ctx.s.ranges?.creatorFit}),'','link')
  const count=span('pin-count')
  const gear=pressed(tool('SlidersHorizontal','身体范围工具',()=>{ctx.showRanges=!ctx.showRanges;ctx.panel(true)}),ctx.showRanges)
  const panel=div('param-body')
  if(epic){
    ctx.watch(()=>{
      const ids=Object.keys(ctx.s.targets),n=ids.filter(k=>pinned(ctx.s,k)).length
      count.textContent=n+' 个已固定'+(ids.length>n?' · '+(ids.length-n)+' 个自动':'')
      clear.disabled=n===0
    })
    if(!ctx.fixed)panel.append(shapeControls(ctx))
    panel.append(div('section-tools',count,clear,gear))
    if(!ctx.fixed)panel.append(ctx.runtime.athletic?muscleControl(ctx):section(ctx,'肌肉定义',[
      info('肌肉清晰度需要可选的 Athletic 体形安装包。'),
      button('打开安装包',()=>ctx.preferences('packages'),'Package','secondary fill')
    ]))
    if(bodyPreset(ctx.s.preset)?.fit==='petite'&&!ctx.file&&!ctx.s.detail.sections){
      const apply=button('应用 '+labelOf(ctx.s.preset)+' 适配',()=>{
        ctx.gluteTab='shape'
        ctx.edit(applyPetiteFit,'commit',{panel:true})
      },'UserRound','secondary fill','在保留已有编辑的同时补充缺失的胸部和臀部设置')
      const row=div('pad',apply)
      ctx.watch(()=>{row.hidden=!!(ctx.s.detail.glutes&&ctx.s.detail.breasts)})
      panel.append(row)
    }
    if(ctx.s.custom||Object.keys(ctx.s.detail||{}).some(key=>!['breasts','glutes','muscleDefinition','proportions','proportionVersion','localContours'].includes(key))){
      panel.append(div('section-tools',toggle('应用 Humanoit 雕刻',!!ctx.s.custom,v=>ctx.edit(s=>s.custom=v,'commit',{panel:true})),
        tool('Info','Creator 适配后的额外塑形',()=>ctx.notify('开启或关闭雕刻面板中的编辑。测量和躯干控制仍保持可用。'))))
    }
    if(ctx.showRanges)panel.append(rangeTools(ctx))
    if(!ctx.file&&!ctx.s.prior&&!ctx.s.layers.length&&ctx.body.native?.identityNames&&Object.hasOwn(ctx.body.presets,ctx.s.preset))
      panel.append(regionalIdentity(ctx))
  }
  if(ctx.fixed){
    panel.append(note('这是固定兼容身体。请先转换它，才能编辑各个尺寸。'),
      div('pad',button('适配参数化身体',()=>ctx.convertFixed(),'UserRound','secondary fill')))
  }
  for(const [group,controls] of Object.entries(groupBy(ctx.body.controls))){
    const ids=controls.filter(c=>!c.diagnostic).map(c=>c.id)
    const pin=epic&&ids.length&&!ctx.fixed?tool('Pin','固定 '+groupLabel(group)+' 组',e=>{
      e.preventDefault();e.stopPropagation()
      pinSet(ctx,ids,!ids.every(k=>pinned(ctx.s,k)))
    },'pin group-pin'):null
    if(pin)ctx.watch(()=>{
      const n=ids.filter(k=>pinned(ctx.s,k)).length
      pressed(pin,n===ids.length);pin.classList.toggle('mixed',n>0&&n<ids.length)
      pin.title=(n===ids.length?'取消固定 ':'固定 ')+groupLabel(group)
    })
    const content=controls.map(c=>param(ctx,ctx.fixed?{...c,diagnostic:true}:c))
    if(epic&&!ctx.fixed&&group==='Global'&&ctx.body.native)content.splice(controls.findIndex(c=>c.id===27)+1,0,fatFit(ctx))
    if(group==='Diagnostics')content.unshift(info('根据适配后的模型测得。这些数值会跟随其他参数变化。'))
    const fields=epic&&!ctx.fixed&&['Upper Torso','Lower Torso'].includes(group)
      ?torsoPanel(ctx,content,pin,unitFactor,group==='Lower Torso'):content
    panel.append(section(ctx,groupLabel(group),fields,false,pin))
  }
  return panel
}

const sectionRegionLabels={Head:'头部',Neck:'颈部',Shoulders:'肩部',Chest:'胸部',Waist:'腰部',Pelvis:'骨盆',Thigh:'大腿',Knee:'膝盖',Calf:'小腿',Ankle:'踝部',Foot:'足部'}
const sectionText=y=>sectionLabel(y).replace(/^([A-Za-z]+) · y (\d+) px$/,(_,region,n)=>(sectionRegionLabels[region]??region)+' · 高度 '+n+' px')
const groups={
  'Upper body':['head','posture','deltoid','armProfile','forearmProfile','hands'],
  'Torso':['abdomen','taper'],
  'Lower body':['contour','shinDefinition','ankles','length','feet','instep']
}
const customGroupLabels={'Upper body':'上半身','Torso':'躯干','Lower body':'下半身'}
export function customBody(ctx){
  const enabled=ctx.s.custom
  const panel=div('param-body',div('pad',
    toggle('应用 Humanoit 雕刻',enabled,v=>ctx.edit(s=>s.custom=v,'commit',{panel:true})),
    info('这些偏移量会在 Creator 适配后应用。关闭后仍会保留你的设置。')))
  if(!enabled)return panel
  const table=Object.fromEntries(localControls.map(([id,label,min=-100,max=100])=>[id,{id,label,min,max,unit:'%',step:1}]))
  for(const [group,ids] of Object.entries(groups))
    panel.append(section(ctx,customGroupLabels[group]??group,ids.map(id=>component(ctx,table[id],s=>s.detail,{inspect:true})),group!=='Lower body'))
  if(ctx.s.detail.sections){
    if(ctx.s.detail.sections.surface){
      const sliders=surfaceControls.map(([id,label,min,max,unit='mm'])=>
        component(ctx,{id,label,min,max,unit,step:1,default:legacyDetail.sections.surface[id]},s=>s.detail.sections?.surface))
      sliders.push(button('恢复躯干塑形',()=>ctx.edit(s=>{
        s.detail.sections.surface={...legacyDetail.sections.surface}
      },'commit',{panel:true}),'RotateCcw','secondary'))
      panel.append(section(ctx,'躯干塑形',sliders,true))
    }
    const rows=ctx.s.detail.sections.rows
    const index=Math.max(0,rows.findIndex(r=>r[0]===(ctx.sectionLevel??462)))
    const axes=['Width','Depth'],axisLabel=name=>name==='Width'?'宽度':'深度'
    const controls=axes.map(k=>component(ctx,{label:axisLabel(k)+'影响',id:'section'+k,unit:'%',min:0,max:150,step:1,default:100},s=>s.detail))
    const local=axes.map((name,k)=>slider(ctx,{label:axisLabel(name)+'调整',unit:'%',min:-30,max:30,step:.5},
      ()=>ctx.s.detail.sections.rows[index][k+1],
      (v,phase)=>ctx.edit(s=>s.detail.sections.rows[index][k+1]=v,phase),
      {saved:s=>s.detail.sections?.rows.find(r=>r[0]===rows[index][0])?.[k+1]??0}))
    const {units}=ctx.s.detail.sections
    const legacy=units===legacyDetail.sections.units
    const pick=select('参考截面',rows.map(([y],i)=>[String(i),legacy?sectionText(y):fmt(100*y/units,1)+'%（距头顶）']),String(index),v=>{
      ctx.sectionLevel=rows[+v][0]
      ctx.panel(true)
    })
    const restore=button('恢复截面',()=>ctx.edit(s=>{
      const level=s.detail.sections.rows[index][0]
      const original=(legacy?legacyDetail.sections:ctx.origin.state.detail.sections)?.rows.find(r=>r[0]===level)
      if(original)s.detail.sections.rows[index]=original.slice()
    },'commit'),'RotateCcw','secondary')
    panel.append(section(ctx,'参考轮廓',[...controls,pick,...local,restore],true))
    panel.append(section(ctx,'手臂截面',[['armCap','肩部收窄'],['forearmTaper','前臂收窄'],['wristTaper','手腕收窄']].map(
      ([id,label])=>component(ctx,{label,id,unit:'%',min:-30,max:30,step:.5},s=>s.detail)),false))
  }
  const profile=new Set(neckSections.map(([id])=>id))
  const profileLabels={'Body profile':'身体轮廓','Neck profile':'颈部轮廓','Landmark offsets':'标志点偏移'}
  for(const name of ['Body profile','Neck profile','Landmark offsets']){
    const rows=Object.entries(sculptOffsets).filter(([id])=>
      (profile.has(id)?'Neck profile':id in profileOffsets?'Body profile':'Landmark offsets')===name)
    panel.append(section(ctx,profileLabels[name],rows.map(([id,[label,min,max]])=>
      slider(ctx,{label,id,min,max,step:.1,unit:'mm'},()=>ctx.s.detail.survey?.[id]??0,
        (v,p)=>ctx.edit(s=>(s.detail.survey??={})[id]=v,p),{inspect:true,saved:s=>s.detail.survey?.[id]??0})),false))
  }
  return panel
}
export function bodyBlend(ctx){
  if(ctx.s.engine==='epic')return nativeBlendPanel(ctx)
  return div('pad stack',info('Momentum 没有可混合的身体预设。'))
}
export function surveyPanel(ctx){
  const panel=div('param-body')
  const tools=div('pad stack',titleRow('站姿测量'),
    info('这些数值跟随当前姿势。可选目标值依据 AIST 1997–98 成年女性样本按 154 cm 插值得到。'))
  const compare=toggle('显示 154 cm 调查目标值',ctx.compareSurvey,v=>{ctx.compareSurvey=v;ctx.panel(true)})
  tools.append(compare)
  panel.append(tools)
  const rows=surveyReport(ctx.body,ctx.model)
  const fields=[]
  for(const [status,label] of [['direct','已测量'],['proxy','估算标志点'],['unsupported','不可用']]){
    const table=div('read-table')
    const list=rows.filter(r=>r.status===status)
    for(const r of list){
      const value=span('number')
      const target=span('target')
      const el=div('read-row',span('metric-name',r.label),value,target)
      el.title=r.method;table.append(el)
      fields.push({id:r.id,value,target})
    }
    if(list.length)panel.append(section(ctx,label+' · '+list.length,table,status!=='unsupported'))
  }
  ctx.watch(()=>{
    const report=surveyReport(ctx.body,ctx.model)
    for(const {id,value,target} of fields){
      const r=report.find(row=>row.id===id)
      const unit=r.unit==='mm'?' mm':'°'
      value.textContent=r.value==null?'—':fmt(r.value,1)+unit
      target.textContent=ctx.compareSurvey&&r.target!=null?fmt(r.target,1):''
    }
  })
  return panel
}
