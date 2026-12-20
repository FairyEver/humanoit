import {gluteControls,gluteSettings} from '../epic/glutes.js'
import {breastControls,breastSettings,physicsControls,physicsSettings} from '../epic/breasts.js'
import {button,choose,div,fmt,slider,span,toggle} from './ui.js'

export function torsoPanel(ctx,measurements,pin,factor,lower){
  const key=lower?'glutes':'breasts',label=lower?'Glute':'Breast',nameText=lower?'臀部':'胸部'
  const tab=lower?'gluteTab':'breastTab',selection=lower?'gluteSide':'breastSide'
  const validate=lower?gluteSettings:breastSettings
  const sliders=lower?gluteControls:breastControls
  const keywords=lower?'glutes glute hips buttocks':'breasts breast bust chest'
  const side=ctx[selection]??'both'
  const sides=side==='both'?['left','right']:[side]
  const get=(which,id)=>ctx.s.detail[key]?.[which]?.[id]??0
  const switcher=choose(lower?'下躯干控制':'上躯干控制',[['measure','测量'],['shape',lower?'臀部':'胸部']],
    ctx[tab]??'measure',key=>{if(key==='measure'&&!ctx.motion.dynamic)ctx.motion.stop();ctx[tab]=key;ctx.panel(true)},'torso-tabs')
  const select=choose(nameText+'侧别',[['both','双侧'],['left','左侧'],['right','右侧']],side,key=>{
    ctx[selection]=key;ctx.panel(true)
  })
  const reset=button('重置',()=>ctx.edit(s=>{
    const base=ctx.origin.state.detail[key]
    if(side==='both'){
      if(base)s.detail[key]=structuredClone(base)
      else delete s.detail[key]
    }else{
      const shape=s.detail[key]??={}
      if(base?.[side])shape[side]={...base[side]}
      else delete shape[side]
      if(!validate(shape))delete s.detail[key]
    }
  }),'RotateCcw','link','将所选侧别的'+nameText+'形状重置')
  const readings=span('breast-readings')
  function updateReadings(){
    const value=i=>fmt((ctx.stage.model?.values??ctx.model.values)[i]*factor[ctx.units],2)+' '+ctx.units
    readings.textContent=lower?'臀围 '+value(7)+'  ·  腰围 '+value(4):'胸围 '+value(1)+'  ·  胸宽 '+value(2)
  }
  ctx.watch(()=>{
    const scope=shape=>side==='both'?shape:shape?.[side]
    reset.disabled=JSON.stringify(scope(ctx.s.detail[key]))===JSON.stringify(scope(ctx.origin.state.detail[key]))
    reset.title='将'+nameText+'形状重置为'+ctx.resetLabel
    updateReadings()
    if(pin)pin.hidden=ctx[tab]==='shape'
  })
  const controls=sliders.map(c=>{
    const read=()=>sides.reduce((sum,k)=>sum+get(k,c.id),0)/sides.length
    const set=(v,phase)=>ctx.edit(s=>{
      const shape=s.detail[key]??={}
      shape.physics??=physicsSettings()
      for(const k of sides)(shape[k]??={})[c.id]=v
      const result=validate(shape)
      if(result)s.detail[key]=result
      else delete s.detail[key]
    },phase,{torso:key,updateReadings})
    const tape=lower?(c.id==='high'?8:7):c.id==='spacing'?2:c.id==='lift'?23:1
    const row=slider(ctx,c,read,set,{
      inspect:{side},aria:nameText+' '+c.label,tip:c.tip,ends:ctx.showEnds,
      actual:()=>side==='both'&&get('left',c.id)!==get('right',c.id)?'左右不一致':'',
      hover:on=>ctx.hoverTape(on?tape:null),saved:s=>sides.map(k=>s.detail[key]?.[k]?.[c.id]??0),
      restore:base=>ctx.edit(s=>{
        const shape=s.detail[key]??={}
        for(const k of sides)(shape[k]??={})[c.id]=base.detail[key]?.[k]?.[c.id]??0
        const result=validate(shape)
        if(result)s.detail[key]=result
        else delete s.detail[key]
      })
    })
    row.dataset.search=keywords.split(' ').map(name=>name+' '+c.label).join(' ')
    return row
  })
  const physics=()=>ctx.s.detail[key]?.physics
  const enabled=()=>!!physics()&&physics().enabled!==false
  const enable=toggle(lower?'臀部物理':'软体物理',enabled(),on=>ctx.edit(s=>{
    const shape=s.detail[key]??={}
    shape.physics=physicsSettings(shape.physics)
    if(!on)shape.physics.enabled=false
  }))
  enable.title='新的形状编辑会自动启用物理效果。关闭后可仅与雕刻结果对比。'
  const preview=button(lower?'预览臀部运动':'预览运动',async()=>{
    if(ctx.motion.active||ctx.motion.loading)ctx.motion.stop()
    else await ctx.motion.previewBody()
    ctx.refresh()
  },'Play','link')
  const previewText=preview.querySelector('span')
  const fields=physicsControls.map(c=>{
    const set=(v,phase)=>ctx.edit(s=>{
      const shape=s.detail[key]??={}
      shape.physics=physicsSettings(shape.physics)
      shape.physics[c.id]=v
    },phase,{torso:key,updateReadings})
    const row=slider(ctx,{...c,min:0,max:100,step:1,unit:'%'},()=>physics()?.[c.id]??c.default,set,{
      inspect:{side},aria:nameText+' '+c.label,tip:c.tip,saved:s=>s.detail[key]?.physics?.[c.id]??c.default
    })
    row.dataset.search=label+' physics '+label+' '+c.label
    return row
  })
  const group=div('breast-physics',fields)
  ctx.watch(()=>{
    enable.querySelector('input').checked=enabled()
    group.hidden=!enabled()
    previewText.textContent=ctx.motion.active?(lower?'停止臀部运动':'停止运动'):(lower?'预览臀部运动':'预览运动')
  })
  const fabric=[]
  if(lower){
    const tailored=toggle('定制基础层',ctx.s.look.tailored,on=>ctx.edit(s=>{
      s.look.tailored=on
      if(on)s.look.clothing=false
    }))
    const tension=slider(ctx,{label:'接缝张力',min:0,max:100,step:1,unit:'%'},
      ()=>ctx.s.look.seamTension??70,(v,phase)=>ctx.edit(s=>s.look.seamTension=v,phase),
      {saved:s=>s.look.seamTension??70})
    tension.dataset.search='glutes seam tension shorts fabric'
    ctx.watch(()=>{
      const on=ctx.s.look.clothing===false&&!!ctx.s.look.tailored
      tailored.querySelector('input').checked=on
      tension.style.display=on?'':'none'
    })
    fabric.push(tailored,tension)
  }
  const body=div('torso-controls',switcher,
    div('torso-measures',measurements),
    div('breast-controls',div('breast-tools',select,reset),...controls,readings,div('breast-tools',enable,preview),group,...fabric))
  body.dataset.region=key
  body.dataset.page=ctx[tab]??'measure'
  return body
}
