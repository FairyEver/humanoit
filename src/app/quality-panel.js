import {attr,button,div,h,info,row,section,select,slider,span,toggle} from './ui.js'
import {changeProfile,currentQuality,qualitySet,verifiedQuality,isBuiltIn,profileNames,postLimits,opticalLimits} from '../studio/quality.js'
import {pref,setPref} from './preferences.js'
import {tQualityProfile} from '../i18n/zh-CN.js'
import './quality-panel.css'

const options=[
  ['bDynamicShadows','动态阴影'],['bTransmissionForAllLights','光线透射'],
  ['bSubsurfaceScattering','次表面散射'],['bGlobalIllumination','屏幕空间反弹光'],
  ['bTemporalAA','时间抗锯齿'],['bTonemapper','色调映射'],['bDepthOfField','景深']
]
function available(){
  const base=qualitySet()
  try{
    const profiles=pref('qualityProfiles',[])
    return verifiedQuality({profiles:[...base.profiles,...profiles]})
  }catch{return base}
}
export function qualityPanel(ctx){
  const q=ctx.s.look.quality||available(),p=currentQuality(ctx.s.look.quality)
  const index=q.selected
  const box=div('quality-panel pad stack')
  const library=()=>setPref('qualityProfiles',ctx.s.look.quality.profiles.slice(profileNames.length))
  const action=(type,v)=>{
    const next=structuredClone(q)
    try{
      if(type==='select'&&v==='studio')next.studio=true
      else{
        delete next.studio
        changeProfile(next,type,type==='select'?Number(v):v)
      }
      ctx.edit(s=>{s.look.quality=next},'commit',{panel:true})
      if(type!=='select'&&type!=='reset')library()
    }catch(e){ctx.notify(e.message,true);ctx.panel(true)}
  }
  const opts=[['studio','工作室'],...q.profiles.map((v,i)=>[i,tQualityProfile(v.name)])]
  const selector=select('渲染画质',opts,p?index:'studio',v=>action('select',v))
  box.append(row('渲染画质',selector))
  if(!p){
    box.append(info('工作室视图使用原始浏览器光照。选择 Creator 档位以获得屏幕分辨率和镜头效果。'))
    return box
  }
  const builtin=isBuiltIn(index)
  const name=attr(h('input','quality-name'),{type:'text','aria-label':'档位名称',maxlength:120,spellcheck:'false'})
  name.value=p.name
  name.onchange=()=>action('rename',name.value)
  name.onkeydown=e=>{
    if(e.key==='Escape')name.value=p.name
    if(['Enter','Escape'].includes(e.key)){e.stopPropagation();name.blur()}
  }
  if(!builtin)box.append(row('档位名称',name))
  const controls=div('quality-actions')
  for(const [op,label,icon] of [['add','添加','Plus'],['clone','克隆','Copy'],builtin?['reset','重置','RotateCcw']:['remove','移除','Trash2']]){
    controls.append(attr(button(label,()=>action(op),icon,'secondary'),{'aria-label':label+'档位',title:label+'档位'}))
  }
  box.append(controls)
  const write=(key,field,value,phase='commit',panel=false)=>{
    ctx.edit(s=>{currentQuality(s.look.quality)[key][field]=value},phase,{panel})
    if(phase!=='drag'&&!builtin)library()
  }
  const check=(field,label,key='flags')=>toggle(label,p[key][field],on=>write(key,field,on,'commit',true))
  const c=(group,id,label,step=1,unit='',disabled)=>{
    const bounds=(group==='post'?postLimits:group==='optics'?opticalLimits:{PreviewScreenPercentage:[1,400]})[id]
    const field=s=>currentQuality(s.look.quality)?.[group][id]
    const fallback=qualitySet().profiles[builtin?index:2][group][id]
    const saved=s=>s.look.quality?.profiles?.[index]?.[group]?.[id]??fallback
    return slider(ctx,{label,min:bounds[0],max:bounds[1],step,unit},()=>field(ctx.s)??fallback,
      (value,phase)=>write(group,id,value,phase),{disabled,saved,restore:s=>write(group,id,saved(s))})
  }
  const status=span('quality-resolution')
  ctx.watch(()=>{
    const {width,height,hdr}=ctx.stage.quality.stats
    status.textContent=[width+' × '+height+' px',hdr?'HDR':'SDR'].join(' · ')
  })
  box.append(check('bPreviewingScreenPercentage','使用屏幕百分比'),
    c('flags','PreviewScreenPercentage','屏幕百分比',1,'%',()=>!p.flags.bPreviewingScreenPercentage),status)
  const post=(key,label,step=.01,unit='',disabled)=>c('post',key,label,step,unit,disabled)
  const noDepth=()=>!p.flags.bDepthOfField
  const noTone=()=>!p.flags.bTonemapper
  const source=[['Lumen 全局光照','bLumenGlobalIllumination'],['Lumen 反射','bLumenReflections']].map(([label,key])=>
    row(label,span('quality-source',p.flags[key]?'已请求':'关闭')))
  return div('quality-group',box,
    section(ctx,'视口',[
      ...options.map(([flag,label])=>check(flag,label)),
      info('视图稳定后累积时间采样。反弹光照使用可见表面。')
    ],true),
    section(ctx,'镜头与曝光',[
      c('optics','fstop','光圈',.1,' ƒ',noDepth),
      c('optics','focus','对焦距离',.5,' cm',noDepth),
      info('光圈为零时全部保持清晰。对焦距离为零时跟随环绕中心。'),
      post('AutoExposureBias','曝光偏移',.05,' EV'),
      check('AutoExposureApplyPhysicalCameraExposure','物理曝光','post'),
      info('手动曝光使用 ISO 100 和 1/60 秒快门速度。'),
      post('BloomIntensity','泛光'),post('LensFlareIntensity','镜头光晕'),post('VignetteIntensity','暗角')
    ]),
    section(ctx,'色彩与运动',[
      post('BlueCorrection','蓝色校正',.01,'',noTone),
      post('ExpandGamut','扩展色域',.01,'',noTone),
      post('ToneCurveAmount','色调曲线',.01,'',noTone),
      post('MotionBlurAmount','相机模糊'),post('MotionBlurMax','模糊上限',.1,'%'),
      info('相机运动驱动模糊。单独的关节速度不可用。')
    ]),
    section(ctx,'Unreal 设置',[
      ...source,row('路径追踪',span('quality-source',p.post.PathTracingMaxBounces+' 次反弹')),
      info('这些设置会随档位一起记录。WebGL 无法运行 Lumen 或 Unreal 的路径追踪。')
    ]))
}
