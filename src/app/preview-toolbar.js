import {views,crops} from '../studio/view.js'
import {routines} from '../motion/routines.js'
import {controlFinder} from './control-finder.js'
import {referenceBoard} from './reference-board.js'
import {activePipeline} from '../studio/preview-pipelines.js'
import {previewStyle,previewStyles} from './preview-styles.js'
import {changePreviewMode,pipelineDialog} from './pipeline-dialog.js'
import {tView,tCrop} from '../i18n/zh-CN.js'
import {$,attr,button,choose,div,icon,pressed,select,span,tool} from './ui.js'

/**
 * A mode owns its camera and contributes controls to the shared viewport.
 * @typedef {object} PreviewMode
 * @property {HTMLElement[]} navigation Angle controls in the top bar.
 * @property {HTMLElement[]} actions Tools beside Fit.
 * @property {HTMLElement} [strip] Additional controls above the bottom bar.
 * @property {(factor:number)=>void} zoom
 * @property {()=>void} fit
 * @property {number|null} scale Null when visible cells have different zooms.
 * @property {(target:Element)=>{element:HTMLElement,camera:import('three').Camera}|undefined} surface
 * @property {boolean} [locked] True while marking points on a photo.
 * @property {()=>void} [update]
 * @property {(event:KeyboardEvent)=>boolean} [shortcut]
 * @property {(preserve:boolean)=>void} [onToolChange]
 */

/** @returns {PreviewMode} */
function studioPreview(ctx,host){
  const viewChoices=Object.fromEntries(Object.keys(views).map(id=>[id,tView(id)]))
  const cropChoices=Object.fromEntries(Object.keys(crops).map(id=>[id,tCrop(id)]))
  const angle=select('相机角度',viewChoices,'front',key=>{ctx.view.orient(key);ctx.updateView()},'flat')
  const name=span('camera-label',tView('front'))
  const view=div('cam-selector',icon('Box',16),name,icon('ChevronDown',13),angle)
  const crop=select('聚焦区域',cropChoices,'full',id=>ctx.focus(id),'flat')
  const area=span('crop-label',tCrop('full'))
  const focus=div('cam-selector crop',area,icon('ChevronDown',13),crop)
  const angles=new Map(Object.entries(views).map(([id,label])=>[label,id]))
  const angleSelect=$('select',angle),cropSelect=$('select',crop)
  const spin=tool('Rotate3D','转盘旋转（空格）',()=>{ctx.view.turntable();ctx.updateView()},'puck')
  return {
    navigation:[view,span('vline'),focus],actions:[spin],
    zoom:factor=>ctx.view.zoom(factor),fit:()=>ctx.focus('full'),
    get scale(){return ctx.stage.baseDistance/ctx.stage.orbit.getDistance()},
    surface(target){
      if(host.contains(target))return {element:host,camera:ctx.stage.camera}
    },
    shortcut(e){
      if(e.repeat||e.target.matches('input'))return false
      if(ctx.tab==='Face'&&ctx.sub==='Transform'&&!ctx.s.rig&&!e.shiftKey&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!ctx.pending){
        const mode=new Map([['q','screen'],['w','move'],['e','rotate'],['r','scale']]).get(e.key.toLowerCase())
        if(mode){
          e.preventDefault()
          ctx.faceTool=mode;ctx.panel(true);ctx.repaint()
          return true
        }
      }
      if(ctx.guides?.pose.shortcut(e.key.toLowerCase()))return true
      if(e.key==='5')ctx.toggleProjection()
      else if(/^(Digit|Numpad)[137]$/.test(e.code)){
        const angles={1:['front','back'],3:['right','left'],7:['top','bottom']}
        ctx.view.orient(angles[e.code.at(-1)][Number(e.shiftKey)])
      }else if(e.key===' '&&!e.target.closest('button,summary,a')){
        e.preventDefault()
        if(ctx.tab==='Animation'||ctx.tab==='Dynamics'&&ctx.motion.active||ctx.tab==='Feet'&&ctx.motion.feet&&ctx.motion.active||ctx.tab==='Pose'&&ctx.sub==='Motion')ctx.motion.play()
        else spin.click()
      }else return false
      return true
    },
    update(){
      const c=ctx.view.name()
      const id=angles.get(c)||Object.keys(views).find(key=>tView(key)===c||views[key]===c)||''
      const shown=id?tView(id):c==='Custom'?'自定义':c
      if(name.textContent!==shown)name.textContent=shown
      if(angleSelect.value!==id)angleSelect.value=id
      const label=tCrop(ctx.crop)||crops[ctx.crop]||crops.full
      if(area.textContent!==label)area.textContent=label
      if(cropSelect.value!==ctx.crop)cropSelect.value=ctx.crop
      pressed(spin,ctx.view.spin)
    }
  }
}

export function previewToolbar(ctx,stage,viewport,host,rack){
  const studio=studioPreview(ctx,host)
  const references=referenceBoard(ctx,stage,viewport,mount)
  /** @returns {PreviewMode} */
  const current=()=>references.active?references:studio
  const finder=controlFinder(ctx,viewport,target=>current().surface(target))
  viewport.append(finder.dot,finder.menu)
  function fit(){
    finder.close()
    const view=current()
    if(!view.locked)view.fit()
  }
  function zoom(factor){
    finder.close()
    const view=current()
    if(!view.locked)view.zoom(factor)
  }
  const minus=tool('Minus','缩小',()=>zoom(1/1.18))
  const plus=tool('Plus','放大',()=>zoom(1.18))
  const readout=button('100%',fit,'','zoom-readout','适配视图')
  const percent=$('span',readout)
  const frame=tool('Scan','适配视图 (F)',fit,'puck fit')
  const style=()=>previewStyle(ctx.s.look)
  const changeStyle=id=>changePreviewMode(ctx,id)
  const settings=attr(tool('SlidersHorizontal','管线设置',()=>pipelineDialog(ctx),'pipeline-button'),{'aria-haspopup':'dialog'})
  const mat=choose('视口模式',previewStyles,style(),changeStyle,'material floating')
  const buttons=Array.from(mat.children)
  const compact=select('预览模式',previewStyles,style(),changeStyle,'material-select')
  const picker=$('select',compact)
  mat.append(compact)
  const toggle=attr(button('参考图',references.openOrClose,'Image','ref-toggle'),{'aria-label':'参考图'})
  const dynamic=attr(button('动态',event=>{
    if(event.shiftKey)ctx.motion.startRoutine(ctx.motion.dynamic?ctx.motion.time:0,{rebuild:true})
    else if(ctx.motion.dynamic)ctx.motion.cancelPreview()
    else ctx.motion.startRoutine()
  },'Activity','dynamic-toggle'),{'aria-label':'动态'})
  const actions=div('floating preview-actions')
  const bar=div('stage-bottom pg-scene-foot',div('floating zoom',minus,readout,plus),finder.toggle,mat,settings,dynamic,toggle,actions)
  stage.append(bar)
  let mounted
  function mount(){
    const view=current()
    if(mounted===view)return
    finder.close()
    mounted?.strip?.remove()
    for(const node of mounted?.navigation||[])node.remove()
    rack.append(...view.navigation)
    actions.replaceChildren(...view.actions,frame)
    if(view.strip)bar.before(view.strip)
    pressed(toggle,references.active)
    toggle.title=references.active?'关闭参考图':'与参考图对比'
    mounted=view
  }
  mount()
  function update(){
    const view=current()
    view.update?.()
    const hidden=ctx.tab!=='Body'||ctx.s.engine!=='epic'||!!ctx.comparing||references.active
    if(dynamic.hidden!==hidden)dynamic.hidden=hidden
    pressed(dynamic,ctx.motion.dynamic)
    const preparing=ctx.motion.dynamic&&ctx.motion.loading
    const live=ctx.motion.provisional
    const caption=live?'动态 · 实时':preparing?'准备中…':'动态'
    if(dynamic.lastElementChild.textContent!==caption)dynamic.lastElementChild.textContent=caption
    const busy=String(preparing||live)
    if(dynamic.getAttribute('aria-busy')!==busy)dynamic.setAttribute('aria-busy',busy)
    let tip=live?'最终动作烘焙时实时播放 · 点击取消':ctx.motion.dynamic?(ctx.motion.loading?'加载中… 点击取消':'停止动态预览 (Esc)'):
      '播放 '+routines[ctx.motion.template].label+' · 5 秒循环 · 在设置 → 播放中更改例程'
    tip+=' · Shift+点击重新烘焙'
    const cloth=ctx.motion.clothStats
    if(cloth)tip+=' · NeDO · '+cloth.device+' · '+(cloth.cached?'已缓存':cloth.seconds+' 秒')
    if(dynamic.title!==tip)dynamic.title=tip
    if(ctx.eyes.quick.disabled!==ctx.motion.dynamic)ctx.eyes.quick.disabled=ctx.motion.dynamic
    const scale=view.scale
    const label=scale==null?'混合':Math.round(scale*100)+'%'
    if(percent.textContent!==label)percent.textContent=label
    if(frame.disabled!==!!view.locked){
      for(const b of [minus,plus,readout,frame,finder.toggle])b.disabled=!!view.locked
    }
  }
  function sync(){
    references.sync()
    const active=style()
    for(const b of buttons)pressed(b,b.dataset.id===active)
    if(picker.value!==active)picker.value=active
    const pipeline=activePipeline(ctx.s.look)
    const title=pipeline.label+' 设置'
    if(settings.title!==title||settings.getAttribute('aria-label')!==title)attr(settings,{title,'aria-label':title})
  }
  function shortcut(e){
    const key=e.key.toLowerCase(),view=current()
    if(e.altKey||e.target.matches('input:not([type=range]),textarea,select,[contenteditable]'))return false
    if(!view.locked&&(key==='i'||key==='escape'&&finder.active)){
      if(!e.repeat)finder.change()
      return true
    }
    if(key==='f'){if(!e.repeat)fit();return true}
    if(key==='tab'&&!e.shiftKey&&(e.target===document.body||e.target.nodeName==='CANVAS')){
      e.preventDefault()
      if(!e.repeat)ctx.maximize()
      return true
    }
    if(view.shortcut?.(e)){
      finder.close()
      return true
    }
    return false
  }
  function toolChanged(preserve=false){
    current().onToolChange?.(preserve)
  }
  return {bar,finder,references,update,sync,shortcut,toolChanged}
}
