import {preference} from '../app/preferences.js'
import {web} from '../platform/host.js'
import {companionEnabled,ensureCompanion} from '../platform/companion.js'
import {hairRequest as api} from './service.js'
import {hairDevice,hairSetup} from './setup.js'
import {saveAsset,getAsset} from '../app/storage.js'
import {h,div,button,info,readFile,titleRow,attr} from '../app/ui.js'
import './create.css'
import './progress.css'

export function steps(index){
  return div('hair-steps',...['设计','人像','贴合','完成'].map((name,i)=>
    attr(h('span',i===index?'current':i<index?'complete':'',h('b','',i<index?'✓':String(i+1)),name),{'aria-current':i===index?'step':'false'})))
}

const imageData=src=>/^data:image\/(png|jpeg);base64,/.test(src)
// SAFE-Hair accepts a 12 MiB source. Larger references can still go to Nano Banana.
const tooLargeForFit=src=>src?.length>16*1024*1024+23
const readImage=async id=>new TextDecoder().decode(await getAsset(id))

// Only the fitting loop reports a measurable fraction. Startup, decoding
// and applying the finished curves have no predictable duration.
function fitProgress(anchor,stop,startedAt,signal,device){
  const returnBefore=stop.nextSibling
  const time=attr(h('span','hair-fit-time'),{role:'timer','aria-label':'已用时间'})
  const stage=attr(h('span','hair-fit-stage','正在启动 SAFE-Hair…'),{role:'status','aria-atomic':'true'})
  const line=attr(h('progress'),{max:500,'aria-label':'SAFE-Hair 进度'})
  const track=div('hair-fit-track',line)
  const title=div('hair-fit-heading',h('strong','','正在生成 3D 头发'),time)
  const estimate=h('span','',device==='CPU'?'CPU · 需要数分钟':'通常 1–2 分钟')
  const footer=div('hair-fit-footer',estimate,stop)
  const box=div('hair-fit-progress',title,track,stage,footer)
  anchor.before(box)
  function tick(){
    const seconds=Math.max(0,Math.floor((Date.now()-startedAt)/1000))
    time.textContent=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')
    if(seconds>=120&&device!=='CPU')estimate.textContent='耗时比平时更长'
  }
  tick()
  const clock=setInterval(tick,1000)
  // A long description or a small window can put the action below the fold.
  box.scrollIntoView({block:'nearest',inline:'nearest'})
  function close(){
    if(!box.parentNode)return
    clearInterval(clock)
    signal.removeEventListener('abort',close)
    returnBefore.before(stop)
    box.remove()
  }
  signal.addEventListener('abort',close,{once:true})
  function update({message,stage:phase,iteration}){
    const fitting=phase==='fit'&&Number.isInteger(iteration)&&iteration>=0&&iteration<line.max
    if(fitting){
      line.value=iteration
      line.setAttribute('aria-label','发丝贴合')
    }else{
      line.removeAttribute('value')
      line.setAttribute('aria-label','SAFE-Hair 进度')
    }
    const text=phase==='fit'&&iteration>=line.max?'正在准备贴合后的发丝…':
      (message||'正在处理人像…')+(fitting?' · '+iteration+' / '+line.max:'')
    if(stage.textContent!==text)stage.textContent=text
  }
  return {update,close}
}

// Retain all old IDs and metadata, including angle references and missing local
// assets. Only render the cards we can still load from this browser.
async function restoreGallery(book,key){
  const saved=localStorage.getItem(key)
  if(!saved)return
  const data=JSON.parse(saved)
  if(!Array.isArray(data?.ids))throw Error('无法打开已保存的发型设计。')
  book.data=data
  data.sets??={}
  for(const id of data.ids){
    try{
      const src=await readImage(id)
      if(imageData(src))book.cards.push({src,id})
    }catch{book.warning='此浏览器中有部分已保存的设计不可用。'}
  }
  book.selected=book.cards.find(card=>card.id===data.ids[data.selected])||book.cards[0]
}

export function createPanel(ctx,ui,load,signal,onGroom){
  const panel=div('hair-create stack'),state=ctx.s
  const hidden=preference('hideResearchHair')
  const terms=info(hidden?'人像贴合已在「设置 → 导出 → 资产用途」中隐藏。':'人像贴合使用 SAFE-Hair，仅限内部非商业研究用途。')
  const progress=div(''),design=div('stack'),review=div('stack')
  const prompt=attr(h('textarea','groom-prompt'),{'aria-label':'描述发型',maxlength:1000,placeholder:'锁骨长度、蓬松栗色波浪、法式刘海…'})
  const defaultHint=prompt.placeholder
  const gallery=div('groom-grid'),msg=attr(info(''),{role:'status'}),warning=info('')
  const jobKey='forma.hair.task.'+state.preset+'.'+state.name
  const promptKey=jobKey+'.prompt',galleryKey=jobKey+'.gallery',safeKey=jobKey+'.safe'
  const rawKey=jobKey+'.raw',recipeKey=jobKey+'.recipe'
  const current=()=>ctx.s===state&&ui.jobKey===jobKey&&panel.isConnected&&!signal?.aborted
  const task=()=>localStorage.getItem(safeKey)
  const startKey=safeKey+'.started'
  function forgetTask(){
    localStorage.removeItem(safeKey)
    localStorage.removeItem(startKey)
  }
  const legacyTask=()=>localStorage.getItem(jobKey)
  ui.token??=0
  if(ui.jobKey!==jobKey||!ui.book){
    ui.jobKey=jobKey;ui.reference=null;ui.review=false
    const book=ui.book={cards:[],data:{ids:[],sets:{}},restoring:true}
    book.ready=restoreGallery(book,galleryKey).catch(()=>{
      book.failed=true;book.warning='无法打开已保存的发型设计。您的图库未被改动。'
    }).finally(()=>book.restoring=false)
  }
  const book=ui.book
  const active=()=>ui.review==='photo'?ui.reference:book.selected?.src
  const meta=()=>book.data.sets[book.selected?.id]
  prompt.value=localStorage.getItem(promptKey)||''
  prompt.oninput=()=>localStorage.setItem(promptKey,prompt.value)

  function select(card){
    book.selected=card
    ui.review='gallery'
    book.data.selected=book.data.ids.indexOf(card.id)
    localStorage.setItem(galleryKey,JSON.stringify(book.data))
    draw()
  }
  async function addDesign(src,style,valid){
    if(!imageData(src))throw Error('Nano Banana 未返回 PNG 或 JPEG 人像。')
    const {id}=await saveAsset(new TextEncoder().encode(src).buffer,'发型人像')
    if(!valid())return
    let card=book.cards.find(c=>c.id===id)
    if(!card){
      card={src,id}
      book.cards.push(card)
      book.data.ids.push(id)
    }
    book.data.sets[id]??={portrait:true,style}
    select(card)
  }

  const pickImage=async()=>useReference(await readFile('.png,.jpeg,.jpg'))
  const attach=button('添加参考图',pickImage,'Image','secondary')
  const replace=button('更换',pickImage,'RefreshCw','secondary')
  const remove=button('移除参考图',()=>setReference(null),'X','link')
  const thumb=attr(h('img'),{alt:'发型参考图'})
  const empty=div('hair-attach',attach,info('拖放或粘贴 PNG 或 JPG'))
  const photoHint=info('')
  const attached=div('hair-reference',div('stack',photoHint,div('groom-row',replace,remove)))
  const direct=button('直接使用照片',()=>{ui.review='photo';msg.textContent='';draw()},'ScanFace','secondary fill')
  const promptTitle=titleRow('描述发型')
  const input=div('hair-input stack',empty,attached,direct,promptTitle,prompt)
  let reading=false
  function setReference(src,referenceOnly=false){
    ui.reference=src;ui.referenceOnly=referenceOnly;ui.review=false
    msg.textContent=''
    draw()
  }
  async function useReference(file){
    if(!file||!current()||reading||ui.busy)return
    if(file.size>19e6||!['image/png','image/jpeg'].includes(file.type)){
      msg.textContent='请选择小于 19 MB 的 PNG 或 JPEG 图片。'
      return
    }
    reading=true;draw()
    try{
      const src=await new Promise((resolve,reject)=>{
        const reader=new FileReader()
        reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error)
        reader.readAsDataURL(file)
      })
      const image=new Image()
      image.src=src
      await image.decode()
      if(current())setReference(src)
    }catch{msg.textContent='无法加载此图片，请尝试其他 PNG 或 JPEG。'}
    finally{reading=false;if(current())draw()}
  }
  input.ondragover=e=>{
    if(!e.dataTransfer.types.includes('Files'))return
    e.preventDefault();e.stopPropagation();input.classList.add('dropping')
  }
  input.ondragleave=e=>{if(!input.contains(e.relatedTarget))input.classList.remove('dropping')}
  input.ondrop=e=>{
    if(!e.dataTransfer.files.length)return
    e.preventDefault();e.stopPropagation();input.classList.remove('dropping')
    useReference(e.dataTransfer.files[0])
  }
  window.addEventListener('paste',e=>{
    if(ui.review||!current()||e.defaultPrevented)return
    if(![window,document,document.body].includes(e.target)&&!panel.contains(e.target))return
    const image=e.clipboardData?.files[0]
    if(image){e.preventDefault();e.stopPropagation();useReference(image)}
  },{signal})

  const single=button('使用 Nano Banana 生成',()=>generate(1),'Image','primary fill')
  const gen=button('生成 4 个选项',()=>generate(4),'Layers','secondary fill')
  const refine=button('生成变体',()=>generate(1,true),'RefreshCw','secondary fill')
  const choices=button('查看设计',()=>{ui.review='gallery';msg.textContent='';draw()},'Layers','secondary fill')
  const previous=button('返回提示词',()=>{ui.review=false;msg.textContent='';draw()},'ChevronLeft','link')
  const reuse=button('用作参考图',()=>setReference(active(),!!meta()&&!meta().portrait),'Image','link')
  const commit=button('生成 3D 头发',()=>fit(),'Waypoints','primary fill')
  const resume=button('继续 3D 头发',()=>fit(task()),'Play','secondary fill')
  const dismiss=button('忽略',()=>{
    forgetTask();msg.textContent='已停止跟踪此任务，但它仍可能在本地完成。';draw()
  },'X','link')
  const pending=div('stack',info('此处保存了一个之前的 SAFE-Hair 任务，点击继续以查看结果。'),div('groom-row',resume,dismiss))
  const stop=button('停止等待',()=>{
    ui.token++;ui.busy=false;operation.abort()
    msg.textContent=activity==='concept'?'已停止等待。已提交的图片可能仍会产生费用。':'已停止等待。任务仍可能完成。'
    draw()
    if(activity==='fit')msg.scrollIntoView({block:'nearest'})
  },'Pause','secondary')
  const legacy=button('恢复之前的 3D 任务',()=>pollLegacy(legacyTask()),'RefreshCw','secondary fill')
  const uncertain=info('之前的 3D 请求没有任务 ID。开始新任务前请先查看服务商的任务历史。')
  const reopen=button('查看上次的原始网格',async()=>{
    try{
      const {id,key}=JSON.parse(localStorage.getItem(rawKey))
      const bytes=await getAsset(id)
      if(current())await load(new File([bytes],'Tripo.glb'),key)
    }catch(e){msg.textContent=e.message}
  },'Scan','secondary fill')

  const servicesNote=info(''),description=info(''),fitHint=info(''),varyHint=info('会产生一次 Nano Banana 付费图片请求。')
  const extras=div('groom-views')
  const savedViews=h('details','hair-angles',h('summary','','已保存的参考图'),extras)
  savedViews.ontoggle=async()=>{
    if(!savedViews.open)return
    const card=book.selected
    extras.replaceChildren()
    const names={wearerLeft:'左',back:'背面',wearerRight:'右'}
    for(const [name,id] of Object.entries(meta()?.ids||{})){
      try{
        const src=await readImage(id)
        if(!current()||book.selected!==card||!savedViews.open)return
        if(!imageData(src))continue
        const pick=h('button','',attr(h('img'),{src,alt:names[name]||name}),'用作参考图')
        pick.onclick=()=>setReference(src,true)
        extras.append(pick)
      }catch{msg.textContent='此浏览器中有一个之前的参考图不可用。'}
    }
  }
  const connect=button('连接 Companion',()=>refreshServices(true),'Link2','secondary fill')
  const setup=div('stack',info('连接 Humanoit Companion 以在本地生成人像或贴合头发。'),connect)
  const installed=attr(info(''),{role:'status'})
  const hair=hairSetup(signal,status=>{
    terms.hidden=!hidden&&!hair.card.hidden
    if(!companionEnabled('hair'))return
    const previous=ui.services
    ui.services=status||{...ui.services,safeHair:false}
    if(!status?.safeHair)installed.textContent=''
    else if(previous?.safeHairSetup?.state==='installing')installed.textContent='此电脑上的 SAFE-Hair 已就绪。'
    servicesNote.textContent=!status?'':[
      !status.concept&&'要生成人像，请在「设置 → 集成」中配置 Nano Banana。',
      legacyTask()&&!status.shape&&'请在「设置」中启用 Tripo 以恢复之前的任务。'
    ].filter(Boolean).join(' ')
    // Avoid rebuilding the portrait gallery on every installation progress event.
    if(previous&&status&&previous.safeHair===status.safeHair&&previous.concept===status.concept&&
      previous.shape===status.shape&&hairDevice(previous)===hairDevice(status))return
    draw()
  })
  const galleryTitle=titleRow('选择人像')
  const preview=attr(h('img'),{alt:'选中的人像'})
  const zoom=attr(h('button','hair-portrait',preview),{'aria-label':'放大选中的图片'})
  zoom.onclick=()=>{
    const modal=h('dialog','groom-enlarge hair-zoom',preview.cloneNode())
    document.body.append(modal)
    const close=()=>modal.close()
    modal.onclose=()=>{signal?.removeEventListener('abort',close);modal.remove()}
    signal?.addEventListener('abort',close,{once:true})
    modal.onclick=close;modal.showModal()
  }
  design.append(titleRow('从照片或描述开始'),input,single,gen,
    info('Nano Banana 每张人像消耗一次付费请求，四个选项共消耗四次请求。'),choices)
  review.append(previous,galleryTitle,gallery,zoom,description,commit,fitHint,refine,varyHint,reuse,savedViews)
  panel.append(progress,terms,setup)
  if(!hidden)panel.append(hair.card)
  panel.append(installed,msg,stop,pending,warning,design,review,servicesNote,legacy,uncertain,reopen)

  let checking=false,operation,activity
  book.ready.then(()=>{
    if(!current())return
    if(!prompt.value&&!ui.reference)prompt.value=meta()?.style||''
    draw()
  })
  book.starting?.then(draw,draw)
  function draw(){
    if(signal?.aborted)return
    const busy=!!ui.busy||reading
    setup.hidden=!web||!!ui.services
    connect.disabled=busy||checking
    connect.lastElementChild.textContent=companionEnabled('connection')?'检查服务':'连接 Companion'
    warning.textContent=book.warning||''
    const photo=ui.review==='photo',show=!!ui.review&&!!active()
    const portrait=photo||!!meta()?.portrait
    progress.replaceChildren(steps(ui.busy&&activity==='fit'?2:show?1:0))
    design.hidden=show;review.hidden=!show
    previous.disabled=prompt.disabled=busy
    empty.hidden=!!ui.reference
    promptTitle.querySelector('h3').textContent=ui.reference?'对参考图的修改（可选）':'描述发型'
    prompt.placeholder=ui.reference?'留空则尽量匹配参考发型，或描述想要的变化…':defaultHint
    attached.hidden=!ui.reference
    direct.hidden=hidden||!ui.reference||!!ui.referenceOnly
    photoHint.textContent=hidden||ui.referenceOnly?'Nano Banana 可将此参考图转换为人像。':
      tooLargeForFit(ui.reference)?'直接贴合请选择不超过 12 MiB 的照片；此参考图仍可用于 Nano Banana。':
      '若跳过 Nano Banana，请使用正面照片，确保单张清晰人脸且完整发型在画面内。'
    if(!ui.reference){thumb.remove();thumb.removeAttribute('src')}
    else if(thumb.src!==ui.reference){thumb.src=ui.reference;attached.prepend(thumb)}
    attach.disabled=replace.disabled=remove.disabled=busy
    direct.disabled=busy||tooLargeForFit(ui.reference)
    choices.hidden=!book.cards.length;choices.disabled=busy||book.restoring
    choices.lastElementChild.textContent='查看设计（'+book.cards.length+'）'
    gen.disabled=single.disabled=refine.disabled=busy||book.restoring||book.failed||!ui.services?.concept
    reuse.hidden=photo;reuse.disabled=busy
    gallery.hidden=photo||book.cards.length<2
    galleryTitle.querySelector('h3').textContent=!gallery.hidden?'选择人像':portrait?'检查人像':'已保存的参考图'
    gallery.replaceChildren()
    if(show){
      if(!gallery.hidden)book.cards.forEach((card,i)=>{
        const option=attr(h('button','groom-option',attr(h('img'),{src:card.src,alt:'发型 '+(i+1)})),{'aria-pressed':card===book.selected})
        option.disabled=busy
        option.onclick=()=>{msg.textContent='';select(card)}
        gallery.append(option)
      })
      if(preview.src!==active()){preview.src=active();savedViews.open=false}
      savedViews.hidden=photo||!Object.keys(meta()?.ids||{}).length
      savedViews.inert=busy
      description.textContent=photo?'':meta()?.style||''
    }
    const fitting=ui.busy&&activity==='fit'
    const device=hairDevice(ui.services)
    commit.hidden=hidden||!portrait||fitting
    commit.disabled=busy||!!book.starting||!!task()||!portrait||!ui.services?.safeHair||!onGroom||tooLargeForFit(active())
    fitHint.hidden=hidden||fitting||!ui.services?.safeHair&&portrait&&!tooLargeForFit(active())
    fitHint.textContent=portrait&&tooLargeForFit(active())?'请选择不超过 12 MiB 的人像以生成 3D 头发。':
      portrait&&device==='CPU'?'SAFE-Hair 在您的 CPU 上运行，可能需要数分钟。':
      portrait?'SAFE-Hair 在本地运行'+(device?'（'+device+'）':'')+'。需要 1–2 分钟，首次运行可能更久。':
      '此之前的设计仅为参考。请用它制作一张清晰可见人脸的人像。'
    pending.hidden=hidden||busy||!task()
    resume.disabled=!ui.services?.safeHair||!onGroom
    reopen.disabled=busy
    reopen.hidden=!localStorage.getItem(rawKey)
    legacy.hidden=!legacyTask()
    legacy.disabled=busy||!ui.services?.shape
    uncertain.hidden=!!legacyTask()||!localStorage.getItem(jobKey+'.submission')
    stop.hidden=!ui.busy
  }

  async function run(kind,action){
    if(ui.busy||reading||!current())return
    const token=++ui.token
    const valid=()=>current()&&ui.token===token
    operation=new AbortController()
    const abort=signal?AbortSignal.any([signal,operation.signal]):operation.signal
    activity=kind;ui.busy=true;stop.disabled=false;draw()
    try{await action(valid,abort)}
    catch(e){if(valid())msg.textContent=e.message}
    finally{
      if(ui.token===token){
        ui.busy=false;draw()
        if(kind==='fit'&&current()&&msg.textContent)msg.scrollIntoView({block:'nearest'})
      }
    }
  }
  function generate(count,vary=false){
    const reference=vary?active():ui.reference||undefined
    const style=(vary?(ui.review==='gallery'&&meta()?.portrait?meta().style:''):prompt.value)?.trim()||''
    if(!reference&&!style){prompt.focus();msg.textContent='请描述发型或添加参考图。';return}
    const description=style||'Match the hairstyle in the reference, including length, silhouette, part, texture and color.'
    return run('concept',async(valid,abort)=>{
      for(let variant=0;variant<count;variant++){
        if(!valid())return
        msg.textContent='Nano Banana · 正在生成第 '+(variant+1)+' / '+count+' 个…'
        const result=await api('concept',{portrait:true,reference,variant,requestId:crypto.randomUUID(),
          prompt:vary?description+' Make a close variation with subtle changes to the layering and sweep.':description},abort)
        if(!valid())return
        await addDesign(result.image,style,valid)
      }
      if(valid())msg.textContent=''
    })
  }
  function fit(taskId){
    if(preference('hideResearchHair'))return
    if(!taskId&&commit.disabled)return
    const startedAt=taskId&&Number(localStorage.getItem(startKey))||Date.now()
    return run('fit',async(valid,abort)=>{
      const anchor=taskId?pending:commit
      installed.textContent=msg.textContent=''
      const meter=fitProgress(anchor,stop,startedAt,abort,hairDevice(ui.services))
      try{
        if(taskId)meter.update({message:'正在检查本地任务…'})
        else taskId=await startFit(active(),startedAt)
        await pollFit(taskId,valid,abort,meter)
      }finally{
        meter.close()
      }
    })
  }
  function startFit(image,startedAt){
    // A closed panel may stop polling, but keep the task for explicit resumption.
    book.starting=api('safe-start',{image}).then(result=>{
      if(!result.task)throw Error('SAFE-Hair 未返回任务 ID。')
      localStorage.setItem(safeKey,result.task)
      localStorage.setItem(startKey,String(startedAt))
      return String(result.task)
    }).finally(()=>{book.starting=null;if(current())draw()})
    return book.starting
  }
  async function pollFit(taskId,valid,abort,meter){
    while(valid()&&task()===taskId){
      let result
      const query={task:taskId}
      if(ui.services?.safeHairSetup?.pigment===1)query.pigment=1
      try{result=await api('safe-poll',query,abort)}
      catch(e){
        if(e.status===400&&valid()&&task()===taskId)forgetTask()
        throw e
      }
      if(!valid()||task()!==taskId)return
      if(result.buffer instanceof ArrayBuffer){
        stop.disabled=true
        meter.update({message:'正在为角色贴合头发…'})
        // Paint the final phase before the synchronous scalp registration.
        await new Promise(resolve=>setTimeout(resolve,30))
        if(!valid()||task()!==taskId)return
        await onGroom(result.buffer,result.edge)
        if(task()===taskId)forgetTask()
        if(valid())msg.textContent=''
        return
      }
      meter.update(result)
      await new Promise(resolve=>setTimeout(resolve,1600))
    }
  }
  // Recovery only. Never create or resubmit an earlier provider request.
  function pollLegacy(taskId){
    return run('legacy',async(valid,abort)=>{
      msg.textContent='正在检查之前的任务…'
      while(valid()&&legacyTask()===taskId){
        const result=await api('poll',{task:taskId},abort)
        if(!valid()||legacyTask()!==taskId)return
        if(result instanceof Blob){
          const {key}=JSON.parse(localStorage.getItem(recipeKey)||'{}')
          if(key){
            const {id}=await saveAsset(await result.arrayBuffer(),'Tripo 原始 GLB')
            if(!valid()||legacyTask()!==taskId)return
            localStorage.setItem(rawKey,JSON.stringify({id,key}))
          }
          stop.disabled=true
          await load(new File([result],'Tripo.glb'),key)
          if(legacyTask()===taskId)localStorage.removeItem(jobKey)
          if(valid())msg.textContent=''
          return
        }
        msg.textContent='之前任务 · '+result.progress+'%'
        await new Promise(resolve=>setTimeout(resolve,3200))
      }
    })
  }
  function connectionChanged(){
    if(!companionEnabled('hair')){
      ui.services=null
      installed.textContent=servicesNote.textContent=''
    }else if(!ui.services&&!checking)refreshServices()
    draw()
  }
  async function refreshServices(interactive=false){
    if(checking||!interactive&&!companionEnabled('hair'))return
    checking=true
    connect.disabled=true
    try{
      if(interactive&&!await ensureCompanion('hair',{signal}))return
      servicesNote.textContent='正在检查本地服务…'
      await hair.load()
    }catch(e){
      if(signal?.aborted)return
      ui.services=null
      servicesNote.textContent=e.message
    }finally{
      checking=false
      draw()
    }
  }
  if(companionEnabled('hair'))refreshServices()
  else connectionChanged()
  if(web)window.addEventListener('humanoit-companion-changed',connectionChanged,{signal})
  window.addEventListener('humanoit-keys-changed',()=>refreshServices(),{signal})
  return panel
}
