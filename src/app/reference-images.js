import {getAsset,saveAsset} from './storage.js'
import {readFile,attr,button,h,div,span,clamp} from './ui.js'
import {slot,facePlacement} from './reference-data.js'

const accept='image/png,image/jpeg,image/webp'
const angleNames={Front:'正面',Side:'侧面',Back:'背面',Left:'左侧',Right:'右侧'}
const angleName=angle=>angleNames[angle]??angle
async function decode(bytes){
  const data=new Uint8Array(bytes)
  const type=data[0]===137&&data[1]===80?'image/png':data[0]===255&&data[1]===216?'image/jpeg':
    String.fromCharCode(...data.slice(8,12))==='WEBP'?'image/webp':null
  if(!type)throw Error('请选择 PNG、JPEG 或 WebP 参考图。')
  const url=URL.createObjectURL(new Blob([data],{type}))
  try{
    const image=new Image()
    image.src=url
    await image.decode()
    if(image.naturalWidth*image.naturalHeight>48e6)throw Error()
    return url
  }catch{
    URL.revokeObjectURL(url)
    throw Error('请选择可读且不超过 4800 万像素的参考图。')
  }
}

// Keep one object URL per visible pair. Loading a different project, undoing
// an import or closing the board invalidates any unfinished image reads.
export function referenceImage(ctx,angle,pictures,reset,face=false){
  const key=slot(angle,face)
  let id,url,request=0,upload=0
  function clear(){
    request++;id=null
    for(const image of pictures)image.removeAttribute('src')
    if(url)URL.revokeObjectURL(url)
    url=null
  }
  async function sync(item){
    if((item?.id??null)===id)return
    clear()
    if(!item)return
    const token=request
    id=item.id
    try{
      const next=await decode(await getAsset(id))
      if(token!==request){URL.revokeObjectURL(next);return}
      url=next
      for(const image of pictures)image.src=url
    }catch(e){if(token===request)ctx.notify(angleName(angle)+' 参考图 · '+e.message,true)}
  }
  async function add(file){
    const state=ctx.s,token=++upload,prior=state.attachments[key]
    try{
      file??=await readFile(accept)
      if(!file)return
      if(file.size>32e6)throw Error('请选择小于 32 MB 的参考图。')
      const data=await file.arrayBuffer()
      URL.revokeObjectURL(await decode(data))
      const item=await saveAsset(data,file.name)
      if(token!==upload||state!==ctx.s||prior!==ctx.s.attachments[key]||ctx.loading)return
      reset()
      const placement=face?facePlacement():{height:ctx.stage.figure.geometry.boundingBox.max.y,x:0,y:0,flip:false}
      ctx.edit(s=>s.attachments[key]={...item,...placement},'commit',{scene:false,panel:face})
    }catch(e){ctx.notify(e.message,true)}
  }
  return {sync,add,clear(){upload++;clear()}}
}

// Split sheets in source pixels. A crop becomes a regular attachment so the
// original and all other views remain available through the project history.
export function cropReference(image,angle,apply){
  const width=image.naturalWidth,height=image.naturalHeight
  if(!width||!height)return
  const photo=h('img')
  photo.src=image.src
  const box=div('ref-crop-box'),frame=div('ref-crop-frame',photo,box)
  const modal=attr(h('dialog','window ref-crop'),{'aria-label':'裁剪'+angleName(angle)+'参考图'})
  const fields=['左','上','宽','高'].map(label=>attr(h('input'),{type:'number',min:0,'aria-label':label}))
  const error=span('ref-crop-error')
  const save=button('应用裁剪',async()=>{
    const [x,y,w,h]=values()
    save.disabled=true
    try{
      const canvas=document.createElement('canvas')
      canvas.width=w;canvas.height=h
      canvas.getContext('2d').drawImage(photo,x,y,w,h,0,0,w,h)
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'))
      if(!blob)throw Error('裁剪失败，请尝试更小的区域。')
      if(!modal.open)return
      modal.close()
      await apply(new File([blob],angle+'.png',{type:'image/png'}))
    }catch(e){error.textContent=e.message;save.disabled=false}
  },'Check','primary')
  const values=()=>fields.map(f=>f.valueAsNumber)
  function update(){
    const [x,y,w,h]=values()
    const invalid=!values().every(Number.isInteger)||x<0||y<0||w<=0||h<=0||x+w>width||y+h>height
    save.disabled=invalid
    error.textContent=invalid?'请将裁剪区域保持在图像范围内。':''
    if(!invalid)Object.assign(box.style,{left:100*x/width+'%',top:100*y/height+'%',width:100*w/width+'%',height:100*h/height+'%'})
  }
  function section(x,w){
    ;[x,0,w,height].forEach((n,i)=>fields[i].value=n)
    update()
  }
  const half=Math.floor(width/2)
  const options=div('ref-row',button('整张图像',()=>section(0,width),'','secondary'),
    button('左半部分',()=>section(0,half),'','secondary'),button('右半部分',()=>section(half,width-half),'','secondary'))
  let start
  frame.onpointerdown=e=>{
    const rect=frame.getBoundingClientRect()
    const position=e=>[Math.round(clamp((e.clientX-rect.left)/rect.width,0,1)*width),Math.round(clamp((e.clientY-rect.top)/rect.height,0,1)*height)]
    start=position(e)
    frame.setPointerCapture(e.pointerId)
    frame.onpointermove=m=>{
      if(!frame.hasPointerCapture(m.pointerId))return
      const [x,y]=position(m),[x0,y0]=start
      ;[Math.min(x,x0),Math.min(y,y0),Math.abs(x-x0),Math.abs(y-y0)].forEach((v,i)=>fields[i].value=v)
      update()
    }
  }
  for(const f of fields)f.oninput=update
  section(0,width)
  modal.append(h('h2','','裁剪'+angleName(angle)+'参考图'),span('hint','拖动矩形或输入像素坐标。'),
    frame,options,div('ref-bounds',fields.map(f=>h('label','',f.getAttribute('aria-label'),f))),
    div('ref-row',error,button('取消',()=>modal.close(),'','secondary'),save))
  modal.onclose=()=>modal.remove()
  document.body.append(modal);modal.showModal()
}
