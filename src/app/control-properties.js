import {blocksRigEdit} from '../rig/schema.js'
import {button,div,fmt,info,titleRow,toggle} from './ui.js'
import {propertyNumber,propertyReadout} from './inspector.js'
import {tTab,tSub,tSide} from '../i18n/zh-CN.js'

const groupLabels={Global:'整体','Upper Torso':'上身','Lower Torso':'下身',Neck:'颈部',Arms:'手臂',Legs:'腿部',Diagnostics:'诊断数据',Face:'面部',Eyes:'眼睛',Brows:'眉毛',Nose:'鼻子',Mouth:'嘴部',Cheek:'脸颊',Chin:'下巴',Jaw:'下颌',Forehead:'额头',Head:'头部'}
const groupLabel=group=>groupLabels[group]??group

// Only opt in bindings that resolve their target from the current state.
// A tool can be unmounted while a control is still being inspected.
export function bindControl(ctx,row,c,read,write,extra){
  const {tab,sub}=ctx
  const {inspect,aria=c.label,readonly,saved,restore}=extra
  const key=JSON.stringify([tab,sub,c.group,c.id,aria,inspect.side])
  const scale=()=>extra.factor?.()??1
  const unit=()=>extra.unit?.()??c.unit??''
  const format=v=>Number.isFinite(v)?fmt(v*scale(),extra.places??2)+' '+unit():'自动'
  const bounds=()=>{
    const {min,max}=extra.bounds?.()??c
    return {min:min*scale(),max:max*scale(),disabled:extra.disabled?.()}
  }
  const provider={
    key,title:aria,icon:'SlidersHorizontal',
    valid:()=>!blocksRigEdit(ctx.s,tab,sub)&&(!inspect.valid||inspect.valid()),
    render(watch){
      const label=inspect.measured?'目标':'数值'
      const panel=div('pad stack',info([tab&&tTab(tab),sub&&tSub(sub),c.group&&groupLabel(c.group),inspect.side&&tSide(inspect.side)].filter(Boolean).join(' · ')))
      if(!readonly){
        panel.append(propertyNumber(watch,label,()=>read()*scale(),v=>write(v/scale(),'commit'),bounds,extra.places??2))
        if(inspect.pin){
          const pin=toggle('已固定',extra.pinned(),inspect.pin)
          watch(()=>pin.querySelector('input').checked=extra.pinned())
          panel.append(pin)
        }
      }
      if(inspect.measured||readonly)panel.append(propertyReadout(watch,'测量值',()=>format((inspect.measured||read)())))
      if(!readonly)panel.append(titleRow('范围'),
        propertyReadout(watch,'最小值',()=>format(bounds().min/scale())),
        propertyReadout(watch,'最大值',()=>format(bounds().max/scale())))
      if(saved&&!readonly){
        panel.append(propertyReadout(watch,'重置值',()=>{
          const v=saved(ctx.origin.state)
          return Array.isArray(v)?[...new Set(v.map(format))].join(' / '):format(v)
        }),button('重置控件',()=>restore?restore(ctx.origin.state):write(saved(ctx.origin.state),'commit'),'RotateCcw','secondary fill'))
      }
      if(extra.tip)panel.append(info(extra.tip))
      return panel
    }
  }
  row.inspect=()=>ctx.inspector.select(provider)
  row.dataset.selection=key
  row.addEventListener('click',row.inspect)
  row.addEventListener('focusin',row.inspect)
  row.classList.toggle('inspected',ctx.inspector.selection?.key===key)
}
