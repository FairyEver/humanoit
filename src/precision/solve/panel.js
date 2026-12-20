import {attachPack} from '../../platform/pack-reader.js'
import './panel.css'
import {h,button,div,span,attr,download,readFile} from '../../app/ui.js'
import {anchors} from './surface.js'
import {readMarks} from './marks.js'

const regionNames={All:'全部',Throat:'喉部','Under chin':'下巴下方',Chin:'下巴',Jaw:'下颌',Lips:'嘴唇',Philtrum:'人中','Nose base':'鼻底',Nose:'鼻子',Cheeks:'脸颊',Brows:'眉毛',Eyes:'眼睛',Forehead:'额头',Glabella:'眉间'}
const regionLabel=name=>regionNames[name]??name

export function fitDialog(file,doc,direct,apply){
  if(!file.size||file.size>320e6)throw Error('请选择小于 320 MB 的头部网格。')
  const worker=attachPack(new Worker(new URL('./worker.js',import.meta.url),{type:'module',name:'面部滑块拟合'}))
  const dialog=h('dialog','shape-fit')
  const close=()=>dialog.close()
  dialog.onclose=()=>{worker.terminate();dialog.remove()}
  const status=attr(div('fit-status','正在打开网格…'),{'aria-live':'polite'})
  const body=div('fit-body'),actions=div('actions'),cancel=button('取消',close)
  const footer=(...buttons)=>actions.replaceChildren(cancel,...buttons)
  footer()
  dialog.append(h('strong','','拟合到 3D 表面'),status,body,actions)
  document.body.append(dialog);dialog.showModal()
  const canvas=attr(h('canvas'),{width:900,height:900,'aria-label':'在网格上标记面部标志点'})
  const ctx=canvas.getContext('2d')
  const lens=h('canvas','fit-lens')
  lens.width=lens.height=132
  lens.hidden=true
  const view=div('fit-view',canvas,lens)
  let marks={},sha256,turn=0,drag
  const load=button('加载标记',async()=>{
    const input=await readFile('.json')
    if(!input||!dialog.open)return
    try{
      if(input.size>2e6)throw Error('请选择小于 2 MB 的标记文件或面部拟合报告。')
      const data=JSON.parse(await input.text())
      if(!view.isConnected)return
      marks=readMarks(data,{turn,sha256})
      mark()
      if(!data.sha256)status.textContent='未验证的网格 · 拟合前请检查全部七个标记'
    }catch(error){status.textContent=error.message}
  },'FileUp','link','从之前的报告或标记文件加载七个标记')
  const bite=attr(h('input'),{type:'checkbox'})
  const option=h('label','fit-option',bite,'允许下颌与牙齿变化')
  function mark(){
    const k=Object.keys(marks).length
    status.textContent=k<anchors.length?'标记 '+(k+1)+' / 7 · '+anchors[k][1]:'七个标记已就绪 · 请检查位置'
    draw()
    const back=button('撤销标记',()=>{delete marks[anchors[k-1][0]];mark()})
    back.disabled=!k
    const rotate=button('旋转 90°',()=>{
      turn=(turn+90)%360
      body.replaceChildren();footer();worker.postMessage({turn:90})
    })
    const solve=button('拟合滑块',()=>{
      body.replaceChildren(div('hint','正在按当前表情进行拟合。仅造型控件会发生变化。'))
      footer()
      worker.postMessage({points:marks,doc,direct,fitBite:bite.checked})
    },'ScanFace','primary')
    solve.disabled=k!==7
    footer(rotate,back,solve)
  }
  function draw(){
    ctx.drawImage(source,0,0)
    for(const [x,y] of Object.values(marks)){
      ctx.fillStyle='#ffce58';ctx.strokeStyle='#35200d';ctx.lineWidth=2
      ctx.beginPath();ctx.arc(x,y,6,0,Math.PI*2);ctx.fill();ctx.stroke()
    }
  }
  function pixel(e){
    const rect=canvas.getBoundingClientRect()
    const at=t=>Math.max(0,Math.min(899,Math.floor(t*900)))
    return [at((e.clientX-rect.left)/rect.width),at((e.clientY-rect.top)/rect.height)]
  }
  canvas.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0)return
    const [x,y]=pixel(e)
    drag=Object.keys(marks).find(id=>Math.hypot(marks[id][0]-x,marks[id][1]-y)<12)
    if(drag)canvas.setPointerCapture(e.pointerId)
  }
  canvas.onpointermove=e=>{
    if(!e.isPrimary)return
    const [x,y]=pixel(e)
    if(drag){
      marks[drag]=[x,y]
      draw()
    }
    // Keep the reticle off the mark and show the unpainted source pixels.
    lens.hidden=false
    lens.style.left=x<450?'auto':'4px'
    const c=lens.getContext('2d')
    c.fillStyle='#17191f';c.fillRect(0,0,132,132)
    c.drawImage(source,x-16,y-16,33,33,0,0,132,132)
    c.strokeStyle='#ffce58';c.lineWidth=2
    c.beginPath();c.arc(66,66,6,0,2*Math.PI);c.stroke()
  }
  canvas.onpointerup=e=>{
    if(!e.isPrimary||e.button!==0)return
    const next=anchors[Object.keys(marks).length]
    if(drag||next)marks[drag??next[0]]=pixel(e)
    drag=null;mark()
  }
  canvas.onpointercancel=()=>{drag=null;lens.hidden=true}
  canvas.onpointerleave=()=>{lens.hidden=true}
  const source=attr(h('canvas'),{width:900,height:900})
  function showMarks(){
    drag=null;lens.hidden=true
    body.replaceChildren(view,div('hint','请使用正面朝向的头部。按屏幕从左到右标记眼角，可拖动标记进行修正。'),
      div('fit-tools',option,load),
      div('hint','仅滑块会发生变化，特征点编辑保持不变。拟合后请检查咬合与微笑。'))
    mark()
  }
  function fail(message){
    status.textContent=message;footer();body.replaceChildren()
    worker.terminate()
  }
  worker.onerror=e=>fail(e.message||'无法启动拟合工作线程。')
  worker.onmessage=({data})=>{
    if(data.error)return fail(data.error)
    if(data.message)status.textContent=data.message
    if(data.rgba){
      marks={};sha256=data.sha256
      source.getContext('2d').putImageData(new ImageData(data.rgba,900,900),0,0)
      showMarks()
    }
    if(data.markError){
      showMarks()
      status.textContent=data.markError+' · 请调整标记后重试。'
    }
    if(data.entry){
      const {iteration,validation}=data.entry
      status.textContent='第 '+iteration+' / 12 步 · 保留点平均距离 '+validation.All.mean.toFixed(2)+' mm'
    }
    if(data.fit){
      worker.terminate()
      const {head,report}=data.fit,a=report.history[0].validation,b=report.history.at(-1).validation
      status.textContent=a.All.mean.toFixed(2)+' → '+b.All.mean.toFixed(2)+' mm · '+b.All.n+' 个保留点'
      body.replaceChildren(
        div('hint','保留皮肤点到最近表面的平均距离。请分别检查轮廓与表情。'),
        div('metric','1 mm 以内',span('',a.All.withinMm[1]+' → '+b.All.withinMm[1]+' / '+b.All.n)))
      const worst=report.regressions[0]
      if(worst&&worst.increaseMm>=.005){
        const metric=worst.metric==='mean'?'平均值':'90 分位'
        body.append(div('fit-regression','请检查 '+regionLabel(worst.region)+' · '+metric+' 增加了 '+worst.increaseMm.toFixed(2)+' mm'))
      }
      for(const [name,{mean,n}] of Object.entries(b))if(name!=='All'){
        body.append(div('metric',regionLabel(name)+' ('+n+')',span('',a[name].mean.toFixed(2)+' → '+mean.toFixed(2)+' mm')))
      }
      body.append(div('hint','七个标记的对齐 RMS '+data.rms.toFixed(2)+' mm · 拟合前排除了 '+report.excludedSamples+' 个样本。'),
        div('hint',report.controls+' 个变量 · '+report.history.at(-1).normalWarnings+' / '+report.samples+' 个样本的表面方向不确定。'))
      if(report.limits.length)body.append(div('hint','已达极限 · '+report.limits.join('、')))
      const accept=button('应用拟合',()=>{apply(head);close()},'Check','primary')
      accept.disabled=report.history.length===1
      footer(button('报告',()=>{
        download(JSON.stringify({alignmentRms:data.rms,marks,sha256,turn,...report},null,2),'surface-fit.json','application/json')
      }),accept)
    }
  }
  worker.postMessage({file,base:new URL(import.meta.env.BASE_URL,document.baseURI).href})
}
