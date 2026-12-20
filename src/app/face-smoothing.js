import {smoothRegions} from '../head/smoothing.js'
import {button,choose,div,info,slider,titleRow,toggle} from './ui.js'

export function smoothingPanel(ctx,ui){
  const brush=ui.brush??={radius:12,strength:40,mirror:false,mode:'Smooth'}
  function select(mode){
    brush.mode=mode
    ctx.adding=mode!=='Orbit'
    if(!ctx.adding)return
    if(ctx.dom.finder.active)ctx.dom.finder.change()
    ctx.eyes.set('off')
    if(!ctx.body.head.picker)ctx.body.head.enablePicking().catch(ctx.error)
    if(ctx.dom.references.active)ctx.notify('请关闭参考图后再刷面部。')
    else if(ctx.comparing)ctx.notify('请结束对比后再刷面部。')
  }
  // Only entering this tool explicitly arms a stroke. Redrawing the panel
  // after Escape, undo or selecting Orbit must leave navigation enabled.
  if(ui.armSmooth){
    delete ui.armSmooth
    select('Smooth')
  }
  const active=ctx.adding?brush.mode:'Orbit'
  const change=mode=>{select(mode);ctx.panel(true);ctx.repaint()}
  const hint={
    Smooth:'在面部按住即可平滑局部区域，或拖动连续涂抹。按 Esc 取消笔画。',
    Restore:'按住或拖动可恢复受局部平滑影响的表面。按 Esc 取消笔画。',
    Orbit:'选择“平滑”或“恢复”即可刷面部。任一模式下按住 Alt 拖动可旋转视图。',
    Paint:'拖动可在脸颊、下巴或额头添加区域平滑。按 Esc 取消笔画。',
    Erase:'拖动可减少脸颊、下巴或额头上的区域平滑。按 Esc 取消笔画。'
  }
  const areaLabels={cheeks:'脸颊',chin:'下巴',forehead:'额头'}
  const areas=smoothRegions.map(id=>{
    const read=s=>s.head.smoothing?.[id]??0
    return slider(ctx,{label:areaLabels[id]??id,min:0,max:100,unit:'%'},
      ()=>read(ctx.s),(value,phase)=>ctx.edit(s=>{(s.head.smoothing??={})[id]=value},phase),{saved:read})
  })
  const field=(key,label,min,max,unit)=>slider(ctx,{label,min,max,unit},()=>brush[key],v=>{brush[key]=v;ctx.guides.paint()})
  const local=button('清除局部平滑',()=>ctx.edit(s=>{delete s.head.localSmoothing}),'RotateCcw','link')
  const paint=button('清除涂抹',()=>ctx.edit(s=>{
    const layer=s.head.smoothing
    if(!layer)return
    delete layer.paint
    if(!Object.keys(layer).length)delete s.head.smoothing
  }),'RotateCcw','link')
  ctx.watch(()=>{
    local.disabled=!ctx.s.head.localSmoothing
    paint.disabled=!ctx.s.head.smoothing?.paint
  })
  return div('pad stack',
    titleRow('局域笔刷',toggle('镜像',brush.mirror,v=>{brush.mirror=v})),
    choose('笔刷模式',[['Smooth','平滑','Brush'],['Restore','恢复'],['Orbit','环绕','Orbit']],active,change,'smooth-modes'),
    info(hint[active]),
    field('radius','半径',2,40,'mm'),field('strength','强度',1,100,'%'),
    local,
    titleRow('区域平滑',paint),
    choose('区域笔刷',[['Paint','涂抹'],['Erase','擦除']],active,change),
    ...areas,
    button('重置所有平滑',()=>ctx.edit(s=>{delete s.head.smoothing;delete s.head.localSmoothing}),'RotateCcw','secondary fill'))
}
