import {ensureCompanion,localFetch} from '../platform/companion.js'
import {attr,button,div,download,h,icon,info,pressed,readFile,select,slug,span,titleRow,toggle,tool} from './ui.js'
import {getAsset,saveAsset} from './storage.js'
import {readVoice,voiceSlot,voiceRate,voiceFps,maxVoiceBytes,maxVoiceSeconds,waveform} from '../motion/voice.js'
import './voice.css'

const accept='audio/*,.wav,.mp3,.m4a,.ogg,.flac,.aac,.webm'
function timecode(t){
  const cs=Math.round(t*100)
  return Math.floor(cs/6000)+':'+(cs%6000/100).toFixed(2).padStart(5,'0')
}
const basename=name=>name.replace(/\.[^.]+$/,'')||name

async function bake(ctx,file){
  if(!file.size||file.size>maxVoiceBytes)throw Error('请选择不超过 64 MiB 的非空音频文件。')
  if(!await ensureCompanion('voice'))return
  const bytes=await file.arrayBuffer()
  const decoder=new OfflineAudioContext(1,1,voiceRate)
  const recording=await decoder.decodeAudioData(bytes.slice(0)).catch(()=>{throw Error('无法读取此音频。请尝试 WAV 或 MP3。')})
  if(recording.duration<.02||recording.duration>maxVoiceSeconds)throw Error('请选择时长在 0.02 秒到 10 分钟之间的录音。')
  const mono=new Float32Array(recording.length)
  for(let c=0;c<recording.numberOfChannels;c++){
    const input=recording.getChannelData(c)
    for(let i=0;i<input.length;i++)mono[i]+=input[i]/recording.numberOfChannels
  }
  const peaks=waveform(mono)
  ctx.dom.busy.textContent='正在使用 MetaHuman 烘焙面部动画…'
  const response=await localFetch('voice','/api/voice/bake',{
    method:'POST',headers:{'Content-Type':'application/octet-stream'},body:mono
  },{interactive:false})
  if(!response.ok||response.headers.get('Content-Type')!=='application/octet-stream'){
    const reason=response.headers.get('Content-Type')==='text/plain'&&await response.text()
    throw Error(reason||'请检查本地语音服务是否正在运行，然后重试。')
  }
  const pack=new Uint8Array(await response.arrayBuffer())
  const {length}=readVoice(pack,ctx.body.head.rawControls)
  if(length!==mono.length/voiceRate)throw Error('烘焙的动画与录音不匹配。')
  const data=new Uint8Array(pack.length+bytes.byteLength)
  data.set(pack);data.set(new Uint8Array(bytes),pack.length)
  const mime=/^audio\/[a-z0-9.+_-]{1,64}$/i.test(file.type)?file.type:'audio/wav'
  return saveAsset(data,file.name.trim()||'语音',{duration:length,peaks,mime})
}

export function voiceLibrary(ctx){
  let key,rate=1,loop=false
  const current=()=>ctx.s.attachments[key]
  const configure=audio=>{audio.loop=loop;audio.playbackRate=rate}
  async function load(){
    const item=current()
    const data=new Uint8Array(await getAsset(item.id))
    return readVoice(data,ctx.body.head.rawControls,item)
  }
  async function exportTake(){
    const studio=ctx.stage.figure.studio
    const {confirmHairExport,exportGroom,includeHairNotice}=await import('../hair-studio/export-terms.js')
    const groom=exportGroom(ctx.s.look,studio,'voice')
    if(!await confirmHairExport(groom,studio?.asset,studio?.assetId).catch(e=>{ctx.error(e);return false}))return
    const item=current()
    ctx.motion.stop()
    await ctx.task('正在导出语音动画…',async()=>{
      const clip=await load()
      const {zipSync}=await import('fflate')
      const {exportVoice}=await import('../rig/local.js')
      const name=slug(basename(item.name))
      const glb=await ctx.eyes.still(()=>exportVoice(ctx,name,clip))
      const ext=item.name.match(/\.(wav|mp3|m4a|ogg|flac|aac|webm|opus|aif|aiff)$/i)?.[0]||'.audio'
      const files={[name+'.glb']:glb,[name+ext]:clip.audioBytes}
      includeHairNotice(files,groom,studio?.asset,studio?.assetId)
      download(zipSync(files,{level:1}),name+'-语音.zip','application/zip')
    })
  }
  function panel(area,api){
    const items=Object.entries(ctx.s.attachments).filter(([slot])=>voiceSlot(slot)).reverse()
    if(!current())key=items[0]?.[0]
    const item=current()
    async function add(file){
      if(!file||ctx.loading||!area.isConnected)return
      api.stop()
      const entry=await ctx.task('正在读取录音…',()=>bake(ctx,file))
      if(!entry)return
      key='voice_'+entry.id
      ctx.edit(s=>{s.attachments[key]=entry},'commit',{scene:false,panel:true})
      ctx.focus('head')
      api.start(0,0)
      ctx.notify('正在准备完整动画。保存项目以保留此录音。')
    }
    const upload=button('上传并烘焙语音',async()=>add(await readFile(accept)),'Upload','primary fill')
    const intro=div('pad stack voice-import',titleRow('MetaHuman Animator'),upload,
      info('将音频文件拖到此处或选择录音。在本地烘焙面部、身体、服装和头发。最长 10 分钟，最大 64 MiB。'))
    area.append(intro)
    area.ondragover=e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();intro.classList.add('dragging')}}
    area.ondragleave=e=>{if(!area.contains(e.relatedTarget))intro.classList.remove('dragging')}
    area.ondrop=e=>{
      e.stopPropagation();e.preventDefault();intro.classList.remove('dragging')
      add(e.dataTransfer.files[0])
    }
    if(!item)return ()=>{}
    const clock=span('motion-clock')
    const play=tool('Play','播放语音',api.play,'forward')
    const stop=tool('Square','停止语音',api.stop)
    const focus=tool('ScanFace','聚焦面部',()=>ctx.focus('head'))
    const speed=select('语音速度',[[.5,'0.5×'],[.75,'0.75×'],[1,'1×'],[1.25,'1.25×'],[1.5,'1.5×']],rate,v=>{
      rate=+v
      const {audio}=api.state()
      if(audio)configure(audio)
    },'slim')
    const repeat=toggle('循环',loop,on=>{
      loop=on
      const {audio}=api.state()
      if(audio)configure(audio)
    })
    const range=attr(h('input','motion-time'),{type:'range',min:0,max:item.duration,step:'any','aria-label':'语音时间'})
    const bars=div('voice-bars',item.peaks.map(p=>{
      const bar=h('i')
      bar.style.height=Math.max(4,p)+'%'
      return bar
    }))
    const wave=div('voice-wave',bars,range)
    let resume=false
    range.onpointerdown=()=>{resume=api.state().playing;api.pause()}
    range.oninput=()=>api.start(0,+range.value)
    range.onchange=()=>{if(resume)api.start(1,+range.value);resume=false}
    range.onpointercancel=()=>{resume=false}
    const track=span('motion-heading',basename(item.name))
    track.title=item.name
    const label=span('motion-sub')
    const keep=button('保留此帧',api.keep,'Check','secondary fill')
    const controls=div('motion-buttons',play,stop,repeat,speed)
    const meter=span('motion-frames')
    const transport=div('motion-transport voice-player',div('split',clock,meter),wave,controls)
    const main=div('pad stack motion-main',div('motion-title',div('voice-title',track,label),focus),transport,keep)
    area.append(main)
    const list=div('stack')
    for(const [slot,take] of items){
      const pick=button(basename(take.name),()=>{
        if(slot===key)return api.play()
        api.stop();key=slot;ctx.panel(true);api.start(1,0)
      },'Play','motion-item',take.name)
      pick.append(span('motion-seconds',timecode(take.duration)))
      pressed(pick,slot===key)
      const remove=tool('Trash2','移除 '+take.name,()=>{
        api.stop()
        ctx.edit(s=>{delete s.attachments[slot]},'commit',{scene:false,panel:true})
        ctx.notify('已移除录音和动画。撤销可恢复。')
      })
      list.append(div('voice-take',pick,remove))
    }
    area.append(div('motion-group voice-takes',h('h3','','项目录音'),list,
      info('保存项目以将原始声音和烘焙动画一并保留。')))
    const exportButton=button('导出 GLB 与音频',exportTake,'Download','secondary fill')
    exportButton.disabled=item.duration>180
    area.append(div('pad stack',exportButton,info(exportButton.disabled?'GLB 导出最长支持 3 分钟。完整录音仍保留在项目中。':'ZIP 包含动画绑定和原始录音两个独立文件。模拟服装将被省略。')))
    let filled=0
    return ()=>{
      const {active,playing,loading,time,measuredRate,cached,buffering}=api.state()
      const text=playing?'暂停语音':'播放语音'
      if(play.title!==text){
        play.replaceChildren(icon(playing?'Pause':'Play'))
        play.setAttribute('aria-label',play.title=text)
      }
      const status=loading?'正在准备动作…':buffering?'正在定位…':playing?'播放中':cached?'已烘焙 · 已缓存':'语音片段'
      if(label.textContent!==status)label.textContent=status
      const fps=playing?(measuredRate?measuredRate+' fps 实时':''):voiceFps+' fps 面部'
      if(meter.textContent!==fps)meter.textContent=fps
      stop.disabled=!active&&!loading;keep.disabled=!active||loading||buffering;play.disabled=loading
      clock.textContent=timecode(time)+' / '+timecode(item.duration)
      range.value=time
      range.setAttribute('aria-valuetext',time.toFixed(2)+' 秒')
      const next=Math.round(item.peaks.length*Math.min(1,time/item.duration))
      while(filled<next)bars.children[filled++].classList.add('played')
      while(filled>next)bars.children[--filled].classList.remove('played')
    }
  }
  return {panel,load,configure,get item(){return current()}}
}
