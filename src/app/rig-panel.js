import {rigTypes,isRigged,rigSlots} from '../rig/schema.js'
import {poses} from '../rig/morphs.js'
import {clips,labelOfClip} from '../motion/clip.js'
import {h,div,span,button,icon,tool,info,titleRow,section,select,toggle,attr,slider,download,clamp} from './ui.js'
import './rig-panel.css'

const remove=ctx=>ctx.task('正在移除本地绑定…',async()=>{
  const {removeRig}=await import('../rig/local.js')
  await removeRig(ctx)
})
const status=(name,ready)=>div('rig-state'+(ready?' bound':''),icon(ready?'LockKeyhole':'LockKeyholeOpen',15),h('strong','',name))
const size=n=>(n/1048576).toFixed(1)+' MB'
const friendly=id=>id[0].toUpperCase()+id.slice(1).replace(/([A-Z])/g,' $1').toLowerCase()
const strip=(a,b,c)=>div('rig-counts',...[[a,'身体'],[b,'面部'],[c,'共享']].map(([value,name])=>div('',h('strong','',value),span('',name))))
export function lockedPanel(ctx){
  return div('rig-panel pad stack',status('中性造型已锁定',true),
    info('已拟合的绑定使用此精确造型。移除后即可更改比例或应用其他预设。移除操作可撤销。'),
    button('管理绑定',()=>ctx.switchTab('Pose',true,'Rigging'),'Bone','primary fill'),
    button('移除绑定',()=>remove(ctx),'LockKeyholeOpen','secondary fill'))
}
function preview(ctx){
  const entry=()=>poses.find(p=>p.name===ctx.rigExpression)||poses.find(p=>p.name==='jawOpen')
  const amount=(s=ctx.s)=>{
    const values=Object.entries(entry().channels).sort((a,b)=>b[1]-a[1])
    const [name,peak]=values[0]
    const raw=s.head.rawExpression||{}
    const strength=peak&&raw[name]/peak
    if(!(strength>0)||Object.keys(raw).length!==values.length||!values.every(([key,x])=>Math.abs(raw[key]-x*strength)<1e-6))return 0
    return 100*strength
  }
  const show=(v,phase)=>ctx.edit(s=>{
    s.head.expression={}
    s.head.rawExpression=v>0?Object.fromEntries(Object.entries(entry().channels).map(([id,x])=>[id,x*v/100])):{}
  },phase)
  const list=select('映射表情',poses.map(p=>[p.name,friendly(p.name)]),entry().name,id=>{
    ctx.rigExpression=id;show(100,'commit')
  },'fill')
  return div('stack',titleRow('映射表情',tool('Focus','聚焦表情',()=>ctx.focus('head'))),
    list,slider(ctx,{label:'强度',min:0,max:100,step:1,unit:'%'},amount,show,{
      saved:amount,restore:base=>ctx.edit(s=>{
        s.head.expression=structuredClone(base.head.expression)
        s.head.rawExpression=structuredClone(base.head.rawExpression)
      })
    }),
    div('rig-actions',button('应用姿势',()=>show(100,'commit'),'Smile','secondary'),
      button('中性',()=>show(0,'commit'),'RotateCcw','secondary')))
}
function animationOptions(ctx,shapes){
  const settings=ctx.s.rig.options||{}
  const clip=settings.clip
  const assign=(options,panel=true)=>ctx.edit(s=>s.rig.options={multi:false,reel:false,clip:null,...s.rig.options,...options},'commit',{scene:false,panel})
  const list=select('动画片段',[['','仅绑定姿势'],...Object.keys(clips).map(id=>[id,labelOfClip(id)])],clip?.id||'',id=>{
    assign({clip:id?{id,start:0,end:Math.min(3,clips[id].length)}:null})
  },'fill')
  const content=div('stack',titleRow('皮肤影响'),select('皮肤影响',[['portable','便携 · 4 权重'],['all','全部权重 · DCC']],settings.multi?'all':'portable',id=>{
    ctx.rigMulti=id==='all';assign({multi:ctx.rigMulti})
  },'fill'))
  if(settings.multi)content.append(info('本地组装包包含 Three.js 适配器。与 GLB 一起使用可加载全部关节权重。'),
    button('下载 Three.js 适配器',()=>ctx.task('正在读取 Three.js 适配器…',async()=>{
      const {default:source}=await import('../rig/influences.js?raw')
      download(source,'influences.js','text/javascript')
    }),'FileDown','secondary fill'))
  else content.append(info('标准 Three.js 支持 4 权重。选择“全部权重”可在颈部、肩部和其他活动关节处获得最接近的匹配。'))
  content.append(titleRow('GLB 动作'),list)
  if(clip?.id){
    const {fps,length}=clips[clip.id]
    if(length>1/fps){
      const input=(key,label)=>{
        const field=attr(h('input'),{type:'number','aria-label':label,min:0,max:length,step:'any',value:+clip[key].toFixed(4)})
        field.onchange=()=>{
          const v=Number(field.value)
          const current=ctx.s.rig.options.clip
          const value=key==='start'?clamp(v,0,current.end-1/fps):clamp(v,current.start+1/fps,length)
          field.value=+value.toFixed(4)
          assign({clip:{...current,[key]:value}},false)
        }
        return h('label','rig-time',span('',label),field)
      }
      content.append(div('rig-actions',input('start','起点 (s)'),input('end','终点 (s)')),
        div('rig-duration',span('',length.toFixed(2)+' s · '+fps+' fps'),button('使用完整片段',()=>assign({clip:{id:clip.id,start:0,end:length}}),'','link')))
    }
  }
  if(shapes)content.append(toggle('包含表情检查片段',!!settings.reel,v=>assign({reel:v},false)))
  content.append(button('导出动画绑定',()=>ctx.task('正在准备动画绑定…',async()=>{
    const {exportAsset}=await import('./export.js')
    await exportAsset(ctx,'animation')
  }),'Download','primary fill'))
  return content
}
export function rigPanel(ctx){
  const s=ctx.s,rigged=isRigged(s)
  const panel=div('rig-panel param-body')
  if(!rigged){
    const mode=ctx.rigType||'shapes'
    const group=attr(div('rig-options'),{role:'radiogroup','aria-label':'绑定类型'})
    for(const [id,label] of rigTypes){
      const box=attr(h('input'),{type:'radio',name:'rig-mode',value:id,'aria-label':label})
      box.checked=id===mode
      box.onchange=()=>{ctx.rigType=id}
      group.append(h('label','rig-option',box,div('',h('strong','',label),span('',id==='shapes'?'为 GLB 添加 51 个已拟合表情。':'骨骼动画的最轻量导出。'))))
    }
    const create=()=>ctx.task('正在构建本地绑定…',async()=>{
      const {buildRig}=await import('../rig/local.js')
      return ctx.eyes.still(()=>buildRig(ctx,ctx.rigType||'shapes'))
    })
    panel.append(div('pad stack',status('可编辑造型',false),titleRow('构建本地绑定'),
      info('以中性 A 姿势合并身体与面部。原始姿势和相机会保留在编辑器中。'),
      strip('342','870','27'),group,
      button('构建绑定',create,'Bone','primary fill'),
      info('构建后将锁定造型编辑。姿势、表情、材质、头发和服装仍可编辑。可随时移除绑定。')))
  }else{
    const shapes=s.rig.mode==='shapes'
    const bytes=rigSlots.reduce((v,k)=>v+(s.attachments[k]?.bytes||0),0)
    panel.append(div('pad stack',status('已绑定 · 1,185 个关节',true),
      div('rig-duration',span('',shapes?'51 个造型':'仅关节'),span('',size(bytes))),
      animationOptions(ctx,shapes),
      button('移除绑定',()=>remove(ctx),'LockKeyholeOpen','secondary fill')))
    panel.append(section(ctx,'测试表情',preview(ctx),true))
  }
  panel.append(section(ctx,'关于此绑定',div('stack',
    info('Humanoit 使用已安装的 MetaHuman 模板在本地构建此绑定。Epic 的云端绑定服务是独立的。'),
    info('27 个共享关节只出现一次。保存项目以保留完整绑定。便携 GLB 每顶点支持 4 个影响。'),
    info('51 个 ARKit 姿势不包含独立的 Mouth Close。舌头卷曲通道不可用。请将形态片段与面部关节轨道分开播放。')),false))
  return panel
}
