import {names} from './studio-presets.js'
import {athleticKey} from '../epic/definition.js'
import {blendSources} from '../head/operations.js'
import {readStroke} from '../head/strokes.js'
import {isRigged} from '../rig/schema.js'
import {propertyNumber,propertyReadout} from './inspector.js'
import {div,fmt,info,titleRow,toggle} from './ui.js'
import {tSub} from '../i18n/zh-CN.js'

export function blendProperties(key,title,read){
  return {key,title,icon:'Blend',render(watch){
    const sources=div('stack')
    let last
    watch(()=>{
      const list=read()||[]
      const signature=JSON.stringify(list)
      if(last===signature)return
      last=signature
      sources.replaceChildren(...list.map(({key,preset,weight})=>
        div('read-row',key===athleticKey?'Athletic':names[key]||key||preset,fmt(100*weight,1)+'%')))
      if(!list.length)sources.append(info('尚未指定混合来源。'))
    })
    return div('pad stack',titleRow('混合权重'),sources)
  }}
}

export function markerProperties(ctx,id){
  const mode=ctx.sub
  const mark=ctx.markerList().find(m=>m.id===id)
  const title=mark?.label||'整个头部'
  const key='face:'+mode+':'+id
  if(mode==='Blend')return blendProperties(key,title,()=>blendSources(ctx.s.head,id))
  if(!mark)return null
  const sculpt=mode==='Sculpt'
  const transform=()=>ctx.body.head.transformInfo(ctx.s.head,id)||ctx.s.head.transforms[id]
  const vector=field=>sculpt?readStroke(ctx.s.head,id):transform()?.[field]
  return {
    key,title,icon:'ScanFace',
    valid:()=>!isRigged(ctx.s)&&(!sculpt||ctx.body.head.markers(ctx.s.head).some(m=>m.id===id)),
    render(watch){
      const panel=div('pad stack',info('面部 · '+tSub(mode)))
      for(const field of sculpt?['translation']:['translation','rotation']){
        const rotation=field==='rotation'
        panel.append(titleRow(rotation?'旋转 · °':'位置 · mm'))
        const labels=rotation?['俯仰','偏航','翻滚']:['水平','垂直','深度']
        labels.forEach((label,i)=>{
          panel.append(propertyNumber(watch,label,()=>vector(field)?.[i]??0,v=>{
            const next=[...(vector(field)||[0,0,0])]
            next[i]=v
            ctx.edit(s=>ctx.setMarker(s,mark,field,next,false,sculpt))
          },()=>{
            const [min,max]=ctx.markerLimits(mark,field,i,sculpt)
            return {min,max}
          }))
        })
      }
      if(sculpt){
        const pin=toggle('已固定',false,()=>ctx.toggleMarkerPin(id))
        watch(()=>pin.querySelector('input').checked=ctx.s.head.pins.includes(id))
        panel.append(pin)
      }else{
        panel.append(propertyNumber(watch,'缩放',()=>transform()?.scale??1,
          v=>ctx.edit(s=>ctx.setMarker(s,mark,'scale',v,false,false)),()=>{
            const limits=transform()||mark.limits
            return ctx.s.head.bounds===false?{min:.5,max:1.65}:{min:limits.minScale,max:limits.maxScale}
          }))
      }
      return panel
    }
  }
}

export function faceMeasurement(ctx,metric){
  const id=metric.id
  return {
    key:'distance:'+id,title:metric.label,icon:'Ruler',
    release(){if(ctx.gauge===id){ctx.gauge=null;ctx.guides.paint()}},
    render:watch=>div('pad stack',propertyReadout(watch,'距离',()=>
      fmt(ctx.body.head.measure(ctx.model).find(m=>m.id===id)?.value,2)+' mm'))
  }
}
