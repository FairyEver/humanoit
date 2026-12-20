import {attr,button,div,h,info,pressed,span,toggle} from '../app/ui.js'
import {getAsset} from '../app/storage.js'
import {inheritSource} from '../studio/material-slots.js'
import {isRigged} from '../rig/schema.js'
import {createTraceEditor} from './trace-editor.js'
import {detectLips} from './detect.js'
import {decodeLipPhoto,fitTracedLips} from './portrait.js'
import {blendGenerated} from './surface.js'
import {lipServiceStatus,generateLipHeight} from './nano.js'
import {web} from '../platform/host.js'
import {companionEnabled,ensureCompanion} from '../platform/companion.js'
import {createLipPreview} from './preview.js'
import './dialog.css'

export function openLipDialog(ctx,fromFront=false){
  if(ctx.loading||ctx.pending||ctx.motion.active||ctx.comparing)return ctx.notify('请先结束编辑、停止播放并关闭对比，再贴合嘴唇。')
  if(ctx.s.engine!=='epic'||!ctx.body.head)return ctx.notify('请选择 Creator 面部以贴合嘴唇。')
  const original=ctx.s,base=ctx.snapshot(),locked=isRigged(base)
  const front=base.attachments.faceReferenceFront,materials=inheritSource(base.look)
  if(locked&&!materials)return ctx.notify('此绑定已锁定。请启用材质继承以贴合表面。')
  const {dialog,main,close}=ctx.modal('从照片贴合嘴唇',{cls:'lip-dialog'})
  let ref,editor,active,preview,previewTask,output,service,mode='fit',useAI=false
  const input=attr(h('input'),{type:'file',accept:'image/jpeg,image/png,image/webp','aria-label':'嘴唇参考照片'})
  input.hidden=true
  const upload=button('选择照片',()=>input.click(),'Upload','secondary')
  const board=button('使用正面',()=>load(null,true),'ScanFace','secondary')
  board.hidden=!front?.id
  const empty=button('将人像或嘴部裁剪图拖放到此处',()=>input.click(),'Image','lip-drop')
  const photo=div('lip-photo',empty)
  const source=span('lip-caption','本地处理')
  const shape=toggle('形状',!locked,reset)
  const jaw=toggle('下颌与嘴唇姿态',!locked,reset)
  const asym=toggle('允许不对称',false,reset)
  const surface=toggle('表面',materials,reset)
  const checked=el=>el.querySelector('input').checked
  const choices=div('lip-options',shape,jaw,asym,surface)
  const canvas=attr(h('canvas'),{width:640,height:396,'aria-label':'已渲染的嘴唇贴合效果'})
  const placeholder=info('贴合后将在此处显示你的角色。')
  const modes=div('lip-actions')
  for(const [key,label] of Object.entries({fit:'贴合结果',before:'原始',side:'旋转',light:'重新打光',smile:'微笑'})){
    const b=button(label,()=>run(async signal=>{
      const pixels=key==='fit'?chosen().pixels:await render(key,signal)
      signal.throwIfAborted()
      show(pixels,key)
    }),'','secondary small')
    b.dataset.key=key;modes.append(b)
  }
  const result=div('lip-render',canvas,placeholder)
  const metrics=info('比例和位置请使用双眼都可见的人像照片。')
  const fit=button('贴合嘴唇',()=>run(fitCurrent),'Scan','primary')
  const stop=button('停止',()=>active?.abort(),'','secondary')
  const apply=button('应用嘴唇',commit,'Check','primary')
  const cancel=button('取消',close,'','secondary')
  const status=attr(info('选择照片或粘贴图像。源图不会进入你的项目。'),{role:'status'})
  const chart=attr(h('img'),{alt:'发送用于生成的上下唇图表'})
  const connect=button('连接伴侣服务',()=>run(async signal=>{
    if(!await ensureCompanion('lips',{signal}))return
    service=await lipServiceStatus(signal)
  }),'Link2','secondary')
  const gen=button('使用 Nano Banana 生成',generate,'Image','secondary')
  const swap=button('使用本地表面',()=>{
    useAI=!useAI
    show(chosen().pixels)
    message(useAI?'已选择生成的起伏。':'已选择本地起伏。')
    refresh()
  },'ArrowRightLeft','link')
  const aiNote=info('')
  const ai=div('lip-ai',chart,div('lip-ai-body',div('lip-actions',connect,gen,swap),aiNote))
  const columns=div('lip-columns',
    div('lip-column',div('lip-actions',upload,board,source),photo),
    div('lip-column',modes,result,metrics,ai))
  if(!materials)main.append(info('材质覆盖会隐藏自定义表面。请在“材质”下启用“继承界面参数与源贴图”以贴合颜色和起伏。'))
  main.append(input,columns,div('lip-config',choices,fit),
    div('lip-bottom',status,stop,cancel,apply))
  function message(text,error=false){
    status.textContent=text;status.classList.toggle('lip-error',error)
  }
  function chosen(){return useAI?output.generated:output.local}
  function show(pixels,key='fit'){
    mode=key
    canvas.getContext('2d').putImageData(pixels,0,0)
  }
  function fitOptionsEmpty(){return !checked(shape)&&!checked(surface)}
  function refresh(){
    const busy=!!active,canShape=checked(shape)
    dialog.setAttribute('aria-busy',String(busy))
    upload.disabled=board.disabled=empty.disabled=busy
    editor?.setDisabled(busy)
    for(const el of [shape,jaw,asym,surface]){
      el.querySelector('input').disabled=busy||el===shape&&locked||el===surface&&!materials||[jaw,asym].includes(el)&&!canShape
    }
    fit.disabled=busy||!editor?.getTrace()||fitOptionsEmpty()
    apply.disabled=busy||!output
    stop.hidden=!busy
    canvas.hidden=!output;placeholder.hidden=!!output
    for(const b of modes.children){pressed(b,b.dataset.key===mode);b.disabled=busy||!output}
    ai.hidden=!output?.chart
    const connected=companionEnabled('connection')
    connect.hidden=!web||connected&&!!service?.available
    connect.disabled=busy
    connect.lastChild.textContent=connected?'检查 Nano Banana':'连接伴侣服务'
    gen.hidden=!connect.hidden
    gen.disabled=busy||!service?.available
    swap.hidden=!output?.generated
    swap.disabled=busy
    swap.lastChild.textContent=useAI?'使用本地表面':'使用生成的表面'
    aiNote.textContent=!connected?'连接 Humanoit 伴侣服务以使用可选的 Nano Banana 生成。本地表面已就绪可用。':
      service?.available?'一次付费的 Google 请求只会发送此处显示的图表。生成的起伏为估算结果。':
      service?.message||(web?'生成前请检查 Nano Banana 是否可用。':'正在检查本地图像服务……')
    gen.lastChild.textContent=output?.generated?'使用 Nano Banana 重新生成':'使用 Nano Banana 生成'
  }
  function reset(){
    output=null;useAI=false;mode='fit'
    chart.removeAttribute('src')
    editor?.setFit(null)
    metrics.textContent=editor?.getTrace()?.face?'人像 · 使用双眼间距调整宽度和水平位置。':'裁剪图 · 按当前嘴部大小和位置调整比例。'
    message(fitOptionsEmpty()?'请选择要贴合的形状或表面。':locked?'绑定已锁定，仅可更改表面。':'检查轮廓并点击贴合嘴唇。')
    refresh()
  }
  async function run(job){
    if(active||!dialog.open)return
    const controller=active=new AbortController()
    refresh()
    try{await job(controller.signal)}
    catch(e){
      if(dialog.open)message(controller.signal.aborted?'已停止。项目未做更改。':e?.message||'无法贴合此参考图。',!controller.signal.aborted)
    }finally{
      active=null
      if(dialog.open)refresh()
      else dispose()
    }
  }
  function load(file,useFront=false){
    if(!file&&!useFront)return
    run(async signal=>{
      message('正在读取参考图……')
      if(useFront)file=new Blob([await getAsset(front.id)])
      else if(!/^image\/(png|jpeg|webp)$/.test(file.type))throw Error('请选择 PNG、JPEG 或 WebP 图像。')
      const decoded=await decodeLipPhoto(file,useFront&&front.flip)
      signal.throwIfAborted()
      ref=decoded
      editor?.destroy()
      editor=createTraceEditor(ref.image,reset)
      photo.replaceChildren(editor.root)
      source.textContent='本地照片'
      reset();message('正在查找嘴唇边界……')
      let trace
      try{trace=await detectLips(ref.image)}
      catch(e){
        signal.throwIfAborted()
        editor.setTrace(null)
        message(e.message+' 请标记左右嘴角以手动开始。',true)
        return
      }
      signal.throwIfAborted()
      editor.setTrace(trace)
      source.textContent=trace.source+' · '+(trace.confidence<.5?'检查描迹':'自动描迹')
      reset()
      if(trace.confidence>=.5&&!fitOptionsEmpty()){
        await fitCurrent(signal)
        if(trace.checkContact)message('暗线可能是接触阴影。如果嘴唇张开，请关闭“闭合”并选择贴合嘴唇。')
      }else if(fitOptionsEmpty())message('请选择要贴合的形状或表面。')
      else message('检测结果不确定。请先校正轮廓再进行贴合。')
    })
  }
  async function renderer(signal){
    previewTask??=createLipPreview(ctx,base).catch(e=>{previewTask=null;throw e})
    preview=await previewTask
    signal.throwIfAborted()
    return preview
  }
  async function fitCurrent(signal){
    const trace=editor.getTrace()
    if(!trace||fitOptionsEmpty())return
    output=await fitTracedLips(ctx,base,ref,trace,{
      geom:checked(shape),surface:checked(surface),asymmetry:checked(asym),expression:checked(jaw),
      signal,message,renderer
    })
    const {solution,local,chart:url,geom}=output
    useAI=false
    if(url)chart.src=url
    editor.setFit(geom?solution.lines:null)
    show(local.pixels)
    const placement=solution.placement?.portrait?'人像比例':'裁剪比例'
    metrics.textContent=geom?placement+' · 平均轮廓误差 '+solution.before.toFixed(1)+' → '+solution.after.toFixed(1)+' 像素（分析尺寸）。':'仅表面 · 保留原始几何与表情。'
    message('检查贴合结果或拖动描迹进行微调。预览角度和光照均在本地处理。')
  }
  async function render(key,signal){
    const {solution,trace}=output
    return (await renderer(signal)).render(key==='before'?base.head:solution.head,key==='before'?{}:chosen().look,trace,solution.view,key)
  }
  function generate(){
    if(!output?.chart||!service?.available)return
    run(async signal=>{
      message('正在生成起伏……停止仍可能产生费用。')
      const url=await generateLipHeight(output.chart,signal)
      signal.throwIfAborted()
      const look=await blendGenerated(output.local.look,url)
      const {solution,trace}=output
      const pixels=await (await renderer(signal)).render(solution.head,look,trace,solution.view)
      signal.throwIfAborted()
      output.generated={look,pixels};useAI=true;show(pixels)
      message('已选择生成的起伏。应用前请与本地表面进行对比。')
    })
  }
  function commit(){
    if(!output||active)return
    if(ctx.s!==original||ctx.pending||ctx.loading||ctx.motion.active||ctx.comparing||
       JSON.stringify(original.head)!==JSON.stringify(base.head)||JSON.stringify(original.look)!==JSON.stringify(base.look)){
      message('角色已更改。请重新打开贴合以使用新状态。',true)
      return
    }
    const {look}=chosen()
    const {geom,solution}=output
    ctx.edit(s=>{
      if(geom)s.head=structuredClone(solution.head)
      if(look)Object.assign(s.look,look,{shade:'studio'})
    },'commit',{panel:true})
    if(ctx.s!==original)return message('编辑器无法应用此贴合。',true)
    close()
    ctx.notify('已应用嘴唇贴合 · 撤销可恢复之前的设置。')
  }
  function dispose(){
    preview?.dispose();preview=null
    editor?.destroy();editor=null
    output=ref=null
    chart.removeAttribute('src')
  }
  dialog.addEventListener('close',()=>{if(active)active.abort();else dispose()})
  dialog.oncancel=e=>{if(active){e.preventDefault();active.abort()}}
  dialog.ondragover=e=>{e.stopPropagation();e.preventDefault()}
  dialog.ondrop=e=>{e.preventDefault();e.stopPropagation();load(e.dataTransfer.files[0])}
  dialog.onpaste=e=>{
    const file=e.clipboardData.files[0]
    if(file){e.preventDefault();e.stopPropagation();load(file)}
  }
  input.onchange=()=>{load(input.files[0]);input.value=''}
  refresh()
  // Fitting a reference in the browser never needs a companion. Pairing
  // only checks availability, then the user chooses whether to send a chart.
  if(!web)lipServiceStatus().then(s=>{service=s;if(dialog.open)refresh()})
  if(fromFront&&front?.id)load(null,true)
}
