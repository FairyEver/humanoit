import {button,div,info,section,slider,span,tool} from '../app/ui.js'
import {refinementRows,setRefinement} from './lock-refine.js'
import {setGuideWidth} from './guide-width.js'

// Stage a whole pass in the panel. Width-only edits keep the motion bake.
// A new selection starts clean.
export function refineLocks(ctx,ui,area){
  const studio=ctx.stage.figure.studio,groom=ctx.s.look.groom
  const status=span('hint'),hint=info('')
  const defaults=[0,0,0,100],pending=defaults.map(()=>null),values=defaults.slice(),mixed=[]
  let ids=[],rows,widths,filter,zone,zones,edited=false
  const apply=button('应用',()=>commit(pending),'Check','primary','将这些调整应用到所选发束')
  const clear=button('清除',()=>commit(defaults),'RotateCcw','secondary','移除这些发束上的调整')
  const discard=tool('X','放弃待应用的调整',()=>{pending.fill(null);ctx.refresh()})

  function sync(){
    const next=refinementRows(groom),groups=studio.styled?.zones
    if(rows!==next||widths!==groom.guideWidths||filter!==ui.guideFilter||zones!==groups||zone!==ui.zone){
      rows=next;widths=groom.guideWidths;filter=ui.guideFilter;zones=groups;zone=ui.zone
      ids=[]
      for(let i=0;i<(zones?.length??0);i++)
        if((!zone||zones[i]===zone)&&(!filter||filter.has(i)))ids.push(i)
      const byGuide=new Map(rows?.map(row=>[row[0],row]))
      edited=ids.some(id=>byGuide.has(id)||(widths?.[id]??100)!==100)
      for(let k=0;k<defaults.length;k++){
        const current=ids.map(id=>k===3?widths?.[id]??100:byGuide.get(id)?.[k+1]??0)
        mixed[k]=current.some(v=>v!==current[0])
        values[k]=ids.length?Math.round(current.reduce((s,v)=>s+v,0)/ids.length):defaults[k]
      }
      pending.fill(null)
    }
    const changed=pending.some(v=>v!==null)
    status.textContent=ids.length+' 条引导线'+(changed?' · 待应用':'')
    apply.disabled=!ids.length||!changed
    clear.disabled=!edited
    discard.hidden=!changed
    hint.textContent=!ids.length?'请在此分区中选择发束，或选择「全部引导线」。':
      studio.mode==='Guides'||studio.mode==='Shape'?'切换到发丝模式以查看调整后的纤维；引导线会保持形状。':
      mixed.some(Boolean)?'混合字段在调整前会保留每条引导线的原值，应用仅会修改您设置的字段。':
      '「收拢」为负值时会使发丝分散。「错落」最多将每根发丝缩短 20%。「局部粗细」为 100% 时保持整体宽度。'
  }
  function commit(changes){
    if(ctx.loading||!ids.length||ctx.s.look.groom!==groom)return
    const shape=changes.slice(0,3)
    const refit=shape.some((v,k)=>v!==null&&(mixed[k]||v!==values[k]))
    ctx.edit(s=>{
      if(refit)setRefinement(s.look.groom,ids,shape)
      if(changes[3]!==null)setGuideWidth(s.look.groom,ids,changes[3])
      studio.refresh()
    },'commit',{scene:false})
    if(refit&&ctx.motion.active)ctx.motion.refresh()
  }
  ctx.watch(sync)
  const field=(k,label,min,max,unit)=>slider(ctx,{label,min,max,unit},
    ()=>pending[k]??values[k],value=>{
      pending[k]=value===values[k]&&!mixed[k]?null:value
      sync()
    },{disabled:()=>!ids.length,actual:()=>mixed[k]&&pending[k]===null?'混合':''})
  area.append(section(ctx,'调整发束',[
    field(3,'局部粗细',50,180,'%'),field(0,'收拢',-100,100,'%'),
    field(1,'柔化弯曲',0,100,'%'),field(2,'发梢错落',0,30,'mm'),
    hint,div('groom-row',apply,clear,discard)
  ],false,status))
}
