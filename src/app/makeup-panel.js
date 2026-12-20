import {Color} from 'three'
import {div,h,span,button,tool,toggle,row,slider,section,pressed,attr} from './ui.js'
import {makeupTypes,makeupFor,checkedMakeup,namedMakeup,skinLinear,shiftFoundation,hasMakeup} from '../portrait/makeup.js'
import {prepareMakeup,masksReady} from '../portrait/makeup-material.js'
import './makeup-panel.css'

const hex=value=>'#'+new Color(...value).getHexString()
const groupLabels={Foundation:'底妆',Eyes:'眼妆',Blush:'腮红',Lips:'唇妆'}
const displayNames={
  Color:'颜色',PrimaryColor:'主色',SecondaryColor:'次色',Intensity:'强度',Roughness:'粗糙度',Concealer:'遮瑕',
  Opacity:'不透明度',Metalness:'金属感',Edge:'边缘定义',SecondaryStrength:'次色强度',
  None:'无',ThinLiner:'细眼线',SoftSmokey:'柔和烟熏',FullThinLiner:'全段细眼线',CatEye:'猫眼',PandaSmudge:'熊猫晕染',
  DramaticSmudge:'戏剧烟熏',DoubleMod:'双线眼线',ClassicBar:'经典横线',
  Angled:'斜刷',Apple:'苹果肌',LowSweep:'低位扫刷',HighCurve:'高位弧线',
  Natural:'自然',Hollywood:'好莱坞',Cupid:'丘比特弓'
}
const title=name=>displayNames[name]??name.replace(/[A-Z]/g,(c,i)=>(i?' ':'')+c)
const groupLabel=g=>groupLabels[g]??g
export function makeupPanel(ctx){
  const panel=div('param-body creator-eye-panel makeup-panel')
  const get=()=>makeupFor(ctx.s.look)
  const layer=g=>get()[g]
  const named=namedMakeup(ctx.s.preset)
  async function set(next,phase='commit',refresh=false){
    if(ctx.loading)return
    const before=ctx.s
    if(!masksReady(next))await ctx.task('正在准备妆容…',async()=>{await prepareMakeup(next);return true})
    if(ctx.s!==before||!masksReady(next))return
    const live=phase==='drag'&&before.look.shade==='studio'&&!ctx.comparing&&hasMakeup(before.look.creatorMakeup)
    ctx.edit(s=>{
      s.look.creatorMakeup=next;s.look.makeupBase=s.look.skin
      s.look.shade='studio'
      if(live){
        ctx.stage.figure.surface.update(s.look)
        ctx.stage.render()
      }
    },phase,{panel:refresh,scene:!live})
  }
  function put(group,values,phase='commit',refresh=false){
    const m=get()
    return set(checkedMakeup({...m,[group]:{...m[group],...values}}),phase,refresh)
  }
  const number=(g,k,label=title(k))=>slider(ctx,{id:'mk-'+g+'-'+k,label,min:0,max:1,step:.01},
    ()=>layer(g)[k],(n,phase)=>put(g,{[k]:Math.fround(n)},phase),
    {places:3,continuous:true,aria:groupLabel(g)+' '+label,saved:s=>makeupFor(s.look)[g][k]})
  const color=(g,key='Color',name=title(key))=>{
    const input=attr(h('input'),{type:'color','aria-label':groupLabel(g)+' '+name}),out=span('eye-hex')
    const write=(value,phase)=>put(g,{[key]:value,...(g==='Foundation'?{PresetIndex:-1}:{})},phase)
    if(g==='Eyes'&&key==='SecondaryColor'&&layer(g).Type==='PandaSmudge'){
      input.title='熊猫晕染仅使用主色。此颜色会保留给其他图案使用。'
    }
    input.oninput=()=>write([...new Color(input.value).toArray(),1],'drag')
    input.onchange=()=>write([...new Color(input.value).toArray(),1],'end')
    const reset=tool('RotateCcw','重置 '+groupLabel(g)+' '+name,()=>{
      const base=makeupFor(ctx.origin.state.look)[g]
      put(g,{[key]:structuredClone(base[key]),...(g==='Foundation'?{PresetIndex:base.PresetIndex}:{})})
    })
    ctx.watch(()=>{input.value=hex(layer(g)[key]);out.textContent=input.value.toUpperCase()})
    return row(name,div('eye-color',h('label','eye-color-input',input),out,reset),'color-row')
  }
  const preset=i=>put('Foundation',{PresetIndex:i,Color:shiftFoundation(skinLinear(ctx.s.look),i)})
  const palette=attr(div('mk-palette'),{role:'group','aria-label':'底妆调色板'})
  for(let i=0;i<35;i++){
    const c=shiftFoundation(skinLinear(ctx.s.look),i)
    const swatch=attr(h('button'),{type:'button','aria-label':'底妆色号 '+(i+1),title:hex(c).toUpperCase()})
    swatch.style.background=hex(c)
    swatch.onclick=()=>preset(i)
    ctx.watch(()=>pressed(swatch,layer('Foundation').PresetIndex===i))
    palette.append(swatch)
  }
  const area=(group,contents)=>{
    const grid=div('mk-grid'),value=layer(group).Type
    for(const id of makeupTypes[group]){
      const label=title(id),thumb=id==='None'?span('mk-off'):attr(h('img'),{src:'./thumbs/features/'+id+'.webp',alt:'',draggable:false})
      const tile=pressed(attr(h('button','mk-tile',thumb),{type:'button',title:label,'aria-label':groupLabel(group)+' · '+label}),id===value)
      tile.onclick=()=>put(group,{Type:id},'commit',true)
      grid.append(tile)
    }
    const status=span('mk-selection',title(value))
    const items=[grid,...(value==='None'?[]:contents)]
    const box=section(ctx,groupLabel(group),items,true,status)
    box.dataset.layer=group
    return box
  }
  const restore=button(named?'角色妆容':'默认妆容',()=>set(named||checkedMakeup(),'commit',true),'RotateCcw','link')
  const clear=button('全部移除',()=>{
    const next=checkedMakeup(get())
    next.Foundation.bApplyFoundation=false
    for(const key of Object.keys(makeupTypes))next[key].Type='None'
    set(next,'commit',true)
  },'Eraser','link')
  clear.disabled=!hasMakeup(get())
  const foundation=layer('Foundation')
  panel.append(div('mk-head',restore,clear))
  if(ctx.s.look.shade!=='studio')panel.append(div('pad',button('查看材质',()=>set(get(),'commit',true),'Eye','secondary fill')))
  const apply=toggle('应用底妆',foundation.bApplyFoundation,on=>put('Foundation',{bApplyFoundation:on},'commit',true))
  const foundationBox=section(ctx,groupLabel('Foundation'),[apply,...(foundation.bApplyFoundation?[
    color('Foundation'),palette,number('Foundation','Intensity'),number('Foundation','Roughness'),number('Foundation','Concealer')
  ]:[])],true)
  foundationBox.dataset.layer='Foundation'
  panel.append(foundationBox,
    area('Eyes',[color('Eyes','PrimaryColor','主色'),color('Eyes','SecondaryColor','次色'),number('Eyes','Roughness'),number('Eyes','Opacity'),number('Eyes','Edge','边缘定义'),number('Eyes','SecondaryStrength','次色强度'),number('Eyes','Metalness')]),
    area('Blush',[color('Blush'),number('Blush','Intensity'),number('Blush','Roughness')]),
    area('Lips',[color('Lips'),number('Lips','Roughness'),number('Lips','Opacity'),number('Lips','Metalness')]))
  return panel
}
