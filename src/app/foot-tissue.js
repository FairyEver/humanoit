import {attr,button,choose,div,fmt,h,pressed,select,span,tool} from './ui.js'
import {createFootAnatomy} from '../extremities/foot-anatomy.js'
import {footTissueScene,tissueColors} from './foot-tissue-scene.js'
import './foot-tissue.css'

const layers={bone:'骨骼',muscle:'肌肉',tendon:'肌腱',pad:'趾垫'}
const overlays={anatomy:'解剖',activation:'激活',thickness:'厚度',pressure:'压力',ground:'距地面',clearance:'脚趾离地间隙'}
const inspectors=new WeakMap()
const percent=x=>fmt(x*100,0)+'%'
const mm=x=>fmt(x,1)+' mm'

function legend(mode,stats){
  if(mode==='activation')return '驱动由低到高 · 趾垫显示相对负载'
  if(mode==='thickness')return '预估覆盖层 · 25+ 至 0 mm'
  if(mode==='clearance')return '顶点间隙 · '+stats.gaps.map(x=>fmt(x,1)).join(' / ')+' mm · 低于 5 mm 显示暖色'
  if(mode==='pressure'&&stats.pressure)return '相对压力 · 峰值 '+percent(stats.peak)
  if(mode==='anatomy')return '拖动旋转 · 滚轮缩放 · 点击结构'
  const source=mode==='pressure'?'无负载场 · 显示距地面距离':'距地面距离'
  return source+' · 5 至 0 mm · 最低 '+mm(stats.low)
}

function range(label,value,change){
  const input=attr(h('input'),{type:'range',min:0,max:100,value,'aria-label':label})
  const output=h('output','',value+'%')
  input.oninput=()=>{
    output.textContent=input.value+'%'
    change(input.valueAsNumber)
  }
  return h('label','ft-range',label,input,output)
}

// Use a viewport overlay so the normal Feet editor, undo stack and playback
// controls remain accessible. Close and release all meshes on leaving Feet.
export function openFootTissue(ctx){
  if(inspectors.has(ctx))return inspectors.get(ctx)()
  const {body,stage}=ctx
  const state={side:ctx.side==='right'?'right':'left',mode:'anatomy',opacity:21,axis:'',cut:50,
    layers:new Set(Object.keys(layers)),selected:null,isolate:false,pivots:false}
  let scene,model,closed=false,revision=0,raf=0,version=-1,previousSide=ctx.side
  const viewport=div('ft-viewport'),note=attr(div('ft-notice'),{role:'status'})
  const side=choose('检查足部',[['left','左足'],['right','右足']],state.side,load)
  const closeButton=tool('X','关闭足部解剖',close)
  const pivots=pressed(button('枢轴',()=>{
    state.pivots=!state.pivots
    state.isolate=false
    refresh()
  },'Waypoints','secondary','显示原生踝、跖球与脚趾枢轴'),false)
  const heading=div('ft-row',h('h2','','足部解剖'),side,pivots,closeButton)
  const layerButtons=div('ft-row ft-layers')
  for(const [kind,label] of Object.entries(layers)){
    const b=pressed(button(label,()=>{
      if(state.layers.has(kind))state.layers.delete(kind)
      else state.layers.add(kind)
      if(!state.layers.has(state.selected?.kind))state.selected=null
      state.isolate=false
      refresh()
    }),true)
    b.dataset.kind=kind
    b.style.setProperty('--ft-swatch','#'+tissueColors[kind].toString(16))
    layerButtons.append(b)
  }
  const picker=select('结构',[['','选择结构']],'',i=>pick(i===''?null:model.parts[+i]),'ft-parts')
  const isolate=button('隔离',()=>{
    state.isolate=!state.isolate
    if(state.isolate&&['pressure','ground','clearance'].includes(state.mode)){
      state.mode='anatomy'
      overlay.querySelector('select').value=state.mode
    }
    refresh()
  },'Focus','secondary')
  const overlay=select('诊断叠加层',overlays,state.mode,v=>{
    const plantar=mode=>mode==='pressure'||mode==='ground'
    if(scene&&plantar(v)!==plantar(state.mode))scene.focus(plantar(v)?'sole':'three')
    state.mode=v
    if(['pressure','ground','clearance'].includes(v))state.isolate=false
    refresh()
  })
  const skin=range('皮肤',state.opacity,v=>{state.opacity=v;refresh()})
  const cut=range('剖切',state.cut,v=>{state.cut=v;refresh()})
  const axis=select('剖面',[['','无剖面'],['x','剖面 X'],['y','剖面 Y'],['z','剖面 Z']],'',v=>{state.axis=v;refresh()})
  const cameras=div('ft-cameras',...Object.entries({three:'重置',side:'侧面',sole:'足底',top:'顶视',leg:'小腿'}).map(
    ([id,name])=>button(name,()=>{scene.focus(id);refresh()},id==='three'?'RotateCcw':'','link')))
  const scale=span('ft-scale'),description=span(''),readout=span('ft-readout')
  const credit=attr(h('a','','BodyParts3D'),{href:'./licenses/BodyParts3D.txt',target:'_blank',rel:'noopener'})
  const controls=div('ft-controls',div('ft-row',overlay,skin),layerButtons,div('ft-row',axis,cut),div('ft-row',picker,isolate),readout)
  const footer=div('ft-footer',div('ft-row',scale,description),
    h('p','','动画用预估解剖 · ',credit,' · © The Database Center for Life Science · CC BY 4.0'))
  viewport.append(cameras,note)
  const panel=attr(h('section','foot-tissue',heading,viewport,controls,footer),{'aria-label':'足部解剖'})
  panel.onkeydown=e=>{
    if(e.key==='Escape'){e.stopPropagation();close()}
  }
  const changed=new MutationObserver(check)
  function check(){
    if(ctx.stage!==stage||ctx.body!==body||ctx.tab!=='Feet'||!panel.isConnected)return close()
    if(previousSide!==ctx.side){
      previousSide=ctx.side
      if(ctx.side!=='both'&&ctx.side!==state.side)load(ctx.side)
    }
  }
  function close(){
    if(closed)return
    closed=true
    changed.disconnect()
    stage.onRender.delete(requestFrame)
    cancelAnimationFrame(raf)
    scene?.dispose()
    panel.remove()
    inspectors.delete(ctx)
  }
  function pick(part){
    state.selected=part
    if(part)state.layers.add(part.kind)
    else state.isolate=false
    refresh()
  }
  function refresh(){
    if(!model)return
    const {selected,mode}=state
    for(const b of layerButtons.children)pressed(b,state.layers.has(b.dataset.kind))
    pressed(isolate,state.isolate)
    pressed(pivots,state.pivots&&!state.isolate)
    isolate.disabled=!selected
    const list=picker.querySelector('select')
    const id=selected?String(model.parts.indexOf(selected)):''
    if(list.value!==id)list.value=id
    cut.querySelector('input').disabled=!state.axis
    const surface=!state.isolate&&['pressure','ground','clearance'].includes(mode)
    skin.querySelector('input').disabled=state.isolate||surface
    const stats=scene.paint()
    scale.hidden=mode==='anatomy'
    description.textContent=legend(mode,stats)
    if(selected){
      const drive=selected.kind==='pad'?'负载 '+percent(selected.pressure):
        selected.kind==='bone'?'':'驱动 '+percent(selected.activation)
      readout.textContent=[drive,'覆盖 '+mm(selected.thickness),'距地面 '+mm(selected.ground)].filter(Boolean).join(' · ')
    }else readout.textContent=model.parts.length+' 个结构 · '+(state.side==='left'?'左足':'右足')
  }
  function render(){
    raf=0
    if(!model||closed)return
    const frame=stage.model
    const pos=stage.figure.geometry.attributes.position
    version=pos.version
    const displayed=pos.array.length===body.anchor.length?pos.array:frame.positions
    scene.update(frame,displayed,frame.digits??ctx.s.digits)
    refresh()
  }
  function requestFrame(){
    if(!raf&&model&&version!==stage.figure.geometry.attributes.position.version)raf=requestAnimationFrame(render)
  }
  async function load(id){
    const ticket=++revision
    state.side=id;state.selected=null;state.isolate=false
    for(const b of side.children)pressed(b,b.dataset.id===id)
    scene?.clear();model=null
    pivots.disabled=true
    controls.hidden=cameras.hidden=footer.hidden=true
    note.hidden=false
    note.textContent='正在拟合解剖…'
    try{
      const result=await createFootAnatomy(body,id)
      if(closed||ticket!==revision){result.dispose?.();return}
      model=result
      scene??=footTissueScene(viewport,body,state,pick)
      scene.set(model)
      const list=picker.querySelector('select')
      list.replaceChildren(list.options[0])
      for(const [kind,label] of Object.entries(layers)){
        const group=attr(h('optgroup'),{label})
        model.parts.forEach((p,i)=>{if(p.kind===kind)group.append(new Option(p.label,String(i)))})
        if(group.children.length)list.append(group)
      }
      controls.hidden=cameras.hidden=footer.hidden=false
      note.hidden=true
      pivots.disabled=false
      render()
    }catch(error){
      if(closed||ticket!==revision)return
      scene?.clear();model=null
      controls.hidden=cameras.hidden=footer.hidden=true
      note.hidden=false
      pivots.disabled=true
      note.replaceChildren(span('',error.message),button('打开资源包',()=>ctx.preferences('packages'),'Folder','secondary'),
        button('重试',()=>load(id),'RefreshCw','secondary'))
    }
  }
  ctx.dom.host.parentElement.append(panel)
  inspectors.set(ctx,close)
  changed.observe(ctx.dom.editor,{childList:true})
  stage.onRender.add(requestFrame)
  closeButton.focus({preventScroll:true})
  load(state.side)
  return close
}
