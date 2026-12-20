import {isRigged} from '../rig/schema.js'
import {labelOfClip} from '../motion/clip.js'
import {sequenceCatalog,sequenceInfo,sequencePair,templateIds,faceCSV,faceCSVTemplate,playRate} from '../motion/sequences.js'
import {readMotion} from '../motion/external.js'
import {attr,button,choose,div,download,h,icon,info,pressed,readFile,row,section,select,span,tool} from './ui.js'

export function motionWorkflow(ctx,change){
  return div('pad sequence-choice',choose('动作流程',[['library','预览'],['sequence','创作序列']],
    wantsSequences(ctx)?'sequence':'library',v=>change(v==='sequence')))
}
export function wantsSequences(ctx){
  return ctx.tab==='Pose'&&ctx.sub==='Motion'&&(ctx.creatorSequence??isRigged(ctx.s))
}

export function sequenceControls(ctx){
  const custom=new Map()
  let serial=0,controller='sequence',speed=playRate.default
  const controls=Object.fromEntries(['body','face'].map(kind=>[kind,{mode:'template',template:templateIds[0],specific:''}]))
  const choice=kind=>controls[kind][controls[kind].mode]
  const timing=()=>sequenceInfo(choice('body'),choice('face'),custom)
  const load=()=>sequencePair(choice('body'),choice('face'),custom)
  const available=()=>wantsSequences(ctx)&&isRigged(ctx.s)&&controller==='sequence'&&!!timing()
  const speedChange=v=>speed=Math.min(playRate.max,Math.max(playRate.min,v))
  const kindName=kind=>kind==='body'?'身体':'面部'
  function panel(area,api){
    area.classList.add('sequence-panel')
    const rigged=isRigged(ctx.s)
    const selector=select('动画控制器',[['none','无'],['sequence','动画序列'],['live','Live Link · 仅 Unreal']],
      rigged?controller:'none',value=>{controller=value;api.change()})
    const list=selector.querySelector('select')
    list.disabled=!rigged
    list.querySelector('option[value=live]').disabled=true
    area.append(div('pad stack',row('控制器',selector)))
    const bar=div('sequence-transport')
    ctx.dom.host.parentElement.append(bar)
    if(!rigged){
      area.append(div('pad stack',info('创建绑定以使用创作时间轴。绑定前也可使用预览。'),
        button('前往绑定',()=>ctx.switchSub('Rigging'),'Bone','secondary fill')))
      bar.append(span('','创建绑定前禁用播放'))
      return ()=>{}
    }
    if(controller==='none'){
      area.append(div('pad',info('动画已关闭。编辑器显示你设定的姿势。')))
      bar.remove()
      return ()=>{}
    }
    async function file(kind){
      const f=await readFile(kind==='body'?'.glb,.fbx':'.csv')
      if(!f)return
      api.pause()
      let imported
      await ctx.task('正在读取'+kindName(kind)+'序列…',async()=>{
        if(f.size>(kind==='body'?256:40)*1e6)throw Error('所选文件过大。')
        if(kind==='face')imported=faceCSV(await f.text(),ctx.body.head.rawControls,f.name)
        else{
          const clip=await readMotion(await f.arrayBuffer(),f.name)
          const {fps,frames,length}=clip
          imported={body:{asset:f.name,fps,frames,length},clip}
        }
      })
      if(imported){
        const id='file_'+(++serial)
        custom.set(id,imported);controls[kind].specific=id;controls[kind].mode='specific'
        api.change()
      }
    }
    for(const [kind,title] of [['body','身体'],['face','面部']]){
      const c=controls[kind]
      const id=choice(kind)
      const kindChooser=choose(title+'动画类型',[['template','模板'],['specific','指定']],c.mode,v=>{
        c.mode=v;api.change()
      })
      const items=[['','无']]
      if(c.mode==='template')for(const key of templateIds)items.push([key,labelOfClip(key)])
      else {
        for(const key of templateIds)if(sequenceCatalog[key][kind])items.push([key,sequenceCatalog[key][kind].asset])
        for(const [key,data] of custom)if(data[kind])items.push([key,data[kind].asset])
      }
      const field=select(title+'序列',items,id,key=>{c[c.mode]=key;api.change()})
      const meta=timing()?.[kind]
      const sub=span('sequence-meta',meta?meta.frames+' 个关键帧 · '+Number(meta.fps.toFixed(3))+' fps · '+(meta.length??(meta.frames-1)/meta.fps).toFixed(3)+' s':id?'此模板没有'+kindName(kind)+'关键帧。':'使用设定的'+kindName(kind)+'姿势。')
      if(meta)sub.title=field.querySelector('select').title=meta.asset
      const parts=[kindChooser,field,sub]
      if(c.mode==='specific'){
        parts.push(button(kind==='face'?'导入面部 CSV':'导入 GLB 或 FBX',()=>file(kind),'Upload','secondary fill'))
        if(kind==='face')parts.push(button('下载通道模板',()=>download(faceCSVTemplate(ctx.body.head.rawControls),'face-curves.csv','text/csv'),'Download','link'))
      }
      area.append(section(ctx,title+'动画',parts,true))
    }
    const rate=attr(h('input','sequence-speed'),{type:'number',min:playRate.min,max:playRate.max,step:'any','aria-label':'播放速率'})
    rate.value=String(speed)
    rate.onchange=()=>{if(rate.value&&Number.isFinite(+rate.value))speedChange(+rate.value);rate.value=String(speed)}
    rate.onkeydown=e=>{if(e.key==='Enter')rate.blur()}
    const keep=button('保留配对帧',api.keep,'Check','secondary fill')
    const focus=div('sequence-focus',button('身体',()=>ctx.focus('far'),'PersonStanding','secondary'),
      button('面部',()=>ctx.focus('head'),'ScanFace','secondary'))
    const label=timing()?.body?'身体':'面部'
    area.append(div('pad stack',row('播放速率 · 0.05–10×',rate),focus,keep,
      info(available()?label+'关键帧决定时间轴。另一序列保持其最后一个关键帧。保留帧会保存姿势，但不嵌入序列文件。':'请选择身体或面部序列以启用播放。')))
    const forward=tool('Play','播放动画',()=>api.transport(1),'forward')
    const reverse=tool('Play','反向播放',()=>api.transport(-1),'reverse')
    const stop=tool('Square','停止动画',api.stop)
    const time=attr(h('input','motion-time'),{type:'range',min:0,step:'any','aria-label':'序列时间'})
    const clock=span('motion-clock'),frame=span('motion-frames')
    let resume=0,drag=false
    time.onpointerdown=e=>{
      if(e.button!==0)return
      drag=true;resume=api.state().direction;api.pause()
      time.setPointerCapture(e.pointerId)
    }
    time.oninput=()=>api.seek(+time.value)
    const finish=()=>{
      if(!drag)return
      drag=false
      const dir=resume;resume=0
      if(dir)api.resume(dir,+time.value)
    }
    time.onpointerup=time.onlostpointercapture=time.onpointercancel=finish
    bar.append(reverse,forward,stop,time,clock,frame)
    return ()=>{
      if(!bar.isConnected)return
      const {direction,t,loading,active}=api.state()
      const meta=timing(),len=meta?.length||0
      for(const b of [reverse,forward,stop,time])b.disabled=!meta
      keep.disabled=!meta||loading||!active
      time.max=String(len)
      if(!drag)time.value=String(t)
      time.style.setProperty('--progress',(len?100*t/len:0)+'%')
      time.setAttribute('aria-valuetext',t.toFixed(3)+' 秒')
      clock.textContent=loading?'正在加载…':t.toFixed(2)+' / '+len.toFixed(2)+' s'
      frame.textContent=meta?'关键帧 '+Math.min(meta.frames,Math.round(t*meta.fps)+1)+' / '+meta.frames:''
      for(const [btn,dir,action] of [[reverse,-1,'反向播放'],[forward,1,'播放动画']]){
        const playing=direction===dir
        if(btn.dataset.playing!==String(playing)){
          btn.dataset.playing=String(playing)
          btn.replaceChildren(icon(playing?'Pause':'Play'))
          btn.setAttribute('aria-label',btn.title=playing?'暂停动画':action)
          pressed(btn,playing)
        }
      }
    }
  }
  return {panel,timing,available,load,get key(){return [choice('body'),choice('face')]},get rate(){return speed}}
}
