import {button,info,row,section,select,slider,toggle} from '../app/ui.js'
import {commitCurl,curlSettings,curlStroke,presets} from './lock-curl.js'

// Stage settings locally. A single press settles the entire lock selection
// and records one undo checkpoint, regardless of the number of settings.
export function curlPanel(ctx,ui,ready){
  const studio=ctx.stage.figure.studio
  const settings=ui.curlDraft??=curlSettings({preset:'hollywood'})
  const presetLabels={blowout:'吹风造型',hollywood:'好莱坞波浪',beach:'沙滩波浪',ringlets:'细卷',coils:'螺旋卷'}
  const preset=select('卷曲预设',Object.keys(presets).map(k=>[k,presetLabels[k]??(k[0].toUpperCase()+k.slice(1))]),settings.preset,k=>{
    Object.assign(settings,presets[k],{preset:k})
    ctx.refresh()
  })
  const direction=select('卷曲方向',[['mirror','镜像'],['reverse','反向镜像'],
    ['left','向左'],['right','向右']],settings.direction,v=>settings.direction=v)
  const controls=[
    ['radius','卷曲半径',.1,36,.1,'mm'],['pitch','每圈长度',24,400,1,'mm'],
    ['start','卷曲起始位置',0,.94,.01],['phase','发梢相位',-360,360,1,'°'],
    ['roll','发梢卷绕',-35,45,1,'mm'],['flatness','扁平度',0,1,.01],['tip','发梢半径比例',0,2,.01],['variation','发束变化',0,1,.01]
  ].map(([key,label,min,max,step,unit])=>slider(ctx,{label,min,max,step,unit},()=>settings[key],v=>settings[key]=v))
  const apply=button('应用卷曲',()=>{
    if(!ready()||ctx.motion?.active||ctx.motion?.dynamic)return
    try{
      const {stroke,changed,limited}=curlStroke(studio.styled,ctx.s.look.groom.lockGroups,settings,ui)
      ctx.edit(s=>{commitCurl(s.look.groom,stroke);studio.refresh()},'commit',{scene:false})
      ctx.notify('已卷曲 '+changed+' 个组。'+(limited?' 已增大 '+limited+' 的每圈长度以适应发丝分辨率。':''))
    }catch(error){ctx.error(error)}
  },'','secondary fill')
  ctx.watch(()=>apply.disabled=!ready()||!!ctx.motion?.active||!!ctx.motion?.dynamic)
  return section(ctx,'卷曲发束',[
    info('使用当前分区和发束组。设为 0.5 可卷曲下半部分。尝试其他设置前请先撤销。'),
    row('预设',preset),row('方向',direction),...controls,
    toggle('保持发丝长度',settings.keepLength,v=>settings.keepLength=v),apply
  ])
}
