import {attr,button,choose,div,h,info,select,span} from '../app/ui.js'
import {accessoryFormat,back,blankAccessory} from '../content/accessories.js'
import {browserAccessories} from '../content/accessory-library.js'
import {digitLabel,digitNames} from '../extremities/measure.js'
import {jewelryPattern} from './jewelry-design.js'

// Unroll the entire circumference. Both edges meet behind the wearer.
function draw(canvas,design,draft,width){
  const g=canvas.getContext('2d')
  g.setTransform(canvas.width/(2*back),0,0,-canvas.height/168,canvas.width/2,canvas.height/2)
  g.fillStyle='#202126'
  g.fillRect(-back,-84,2*back,168)
  if(draft){
    for(let x=-260;x<=260;x+=10){
      g.fillStyle=x?'#383a42':'#696c76'
      g.fillRect(x,-84,.6,168)
    }
    for(let y=-80;y<=80;y+=10){
      g.fillStyle=y?'#383a42':'#696c76'
      g.fillRect(-back,y,2*back,.6)
    }
  }
  function stroke(points,size,closed,color=design.finish.color){
    g.beginPath()
    for(const [x,y] of points)g.lineTo(x,y)
    if(closed)g.closePath()
    for(const [weight,tint] of [[size+1,'#111215'],[size,color],[size*.38,'#ffffff55']]){
      g.lineWidth=weight
      g.strokeStyle=tint
      g.stroke()
    }
  }
  jewelryPattern(design,(points,size,closed)=>stroke(points,size,closed))
  if(draft?.length){
    stroke(draft,width,false,'#84caff')
    for(const [x,y] of draft){
      g.fillStyle='#84caff'
      g.fillRect(x-2,y-2,4,4)
    }
  }
}

export function accessoryThumbnail(design){
  const canvas=h('canvas')
  canvas.width=Math.round(2*back)
  canvas.height=168
  draw(canvas,design)
  return attr(h('img','accessory-pattern'),{src:canvas.toDataURL(),alt:''})
}

export function accessoryEditor(ctx,item){
  const {main,close,dialog}=ctx.modal(item?'保存配饰变体':'新建配饰',{cls:'accessory-editor'})
  const library=browserAccessories()
  const local=library.list().flatMap(row=>row.pack?[row.pack]:[])
  const input=(label,attrs)=>attr(h('input'),{'aria-label':label,...attrs})
  const text=(label,value)=>input(label,{type:'text',maxlength:64,value})
  const number=(label,min,max,value,step=1)=>input(label,{type:'number',min,max,step,value})
  const field=(label,control)=>h('label','',span('',label),control)
  const base=item?.accessory.design??blankAccessory().design
  const name=text('设计名称',item?item.name.slice(0,54)+' 变体':base.name)
  const title=text('资源包名称','我的配饰')
  let destination,side=item?.side??base.side,target=item?item.digit??'ankle':base.digit
  const packs=select('目标资源包',[['','新建资源包'],...local.map(p=>[p.id,p.title+' · v'+p.version])],'',id=>{
    destination=local.find(p=>p.id===id)
    title.disabled=!!destination
    title.value=destination?.title??'我的配饰'
  })
  const targets=[['ankle','脚踝'],...['Hands','Feet'].flatMap(area=>digitNames(area).map(d=>[d,digitLabel(area,d)]))]
  const placement=select('佩戴位置',targets,target,v=>target=v)
  const sides=select('侧别',[['left','左侧'],['right','右侧'],['both','两侧']],side,v=>side=v)
  const finish=item?.regions.whole.material??base.finish
  const fit=item?.regions.whole.fit??base.fit
  const color=input('金属色调',{type:'color',value:finish.color})
  const thickness=number('厚度',.5,4,fit.thickness,.05)
  const roundness=number('圆度',0,100,fit.roundness)
  const width=number('线条宽度',1,80,12,.1)
  const canvas=attr(h('canvas'),{width:Math.round(4*back),height:336,'aria-label':'展开的配饰图样'})
  const status=attr(info(''),{role:'status'})
  const bands=structuredClone(base.bands),paths=structuredClone(base.paths)
  const history=[...bands.map(()=>bands),...paths.map(()=>paths)]
  const draft=[]
  let mode='path'
  const designId=crypto.randomUUID()
  function design(){
    const changedTarget=(target==='ankle')!==!base.digit
    return {id:designId,name:name.value,side,...target!=='ankle'&&{digit:target},bands,paths,
      gauge:base.gauge,...base.fitSpan&&!changedTarget&&{fitSpan:base.fitSpan},
      fit:{...fit,clearance:changedTarget?(target==='ankle'?.7:.2):fit.clearance,
        thickness:thickness.valueAsNumber,roundness:roundness.valueAsNumber},
      finish:{color:color.value,metalness:finish.metalness,roughness:finish.roughness}}
  }
  const tool=choose('绘制工具',[['path','路径'],['band','环带']],mode,value=>{
    mode=value
    for(const b of tool.children)b.setAttribute('aria-pressed',String(b.dataset.id===mode))
    render()
  })
  function finishPath(closed){
    paths.push({points:draft.splice(0),width:width.valueAsNumber,closed})
    history.push(paths)
    render()
  }
  const end=button('结束路径',()=>finishPath(false),'','secondary small')
  const loop=button('闭合环线',()=>finishPath(true),'','secondary small')
  const undo=button('撤销',()=>{
    if(draft.length)draft.pop()
    else history.pop()?.pop()
    render()
  },'Undo2','secondary small')
  function render(){
    draw(canvas,design(),draft,width.valueAsNumber||1)
    end.disabled=draft.length<2||!width.checkValidity()||!width.value
    loop.disabled=end.disabled||draft.length<3
    undo.disabled=!draft.length&&!history.length
    tool.lastChild.disabled=!!draft.length
    status.textContent=mode==='path'?'在网格上点击取点，然后结束路径或闭合环线。中心朝前。':
      '点击某一高度以添加环绕整圈的环带。'
  }
  canvas.onclick=event=>{
    if(!width.value||!width.reportValidity())return
    const rect=canvas.getBoundingClientRect()
    const x=Math.round(((event.clientX-rect.left)/rect.width-.5)*2*back/5)*5
    const y=Math.round((.5-(event.clientY-rect.top)/rect.height)*168/5)*5
    if(mode==='band'){
      if(Math.abs(y)+width.valueAsNumber/2>76){status.textContent='请靠近中心或减小线条宽度。';return}
      bands.push({y,width:width.valueAsNumber})
      history.push(bands)
    }else{
      const point=[Math.max(-back,Math.min(back,x)),Math.max(-75,Math.min(75,y))]
      if(draft.length>=3&&draft[0].every((n,i)=>n===point[i]))return finishPath(true)
      if(draft.at(-1)?.every((n,i)=>n===point[i]))return
      draft.push(point)
    }
    render()
  }
  color.oninput=width.oninput=render
  const save=button('保存到服装库',()=>{
    try{
      if(draft.length)throw Error('请先结束路径或撤销剩余的点。')
      if(!destination&&!title.value.trim())return title.focus()
      if(!name.value.trim())return name.focus()
      const pack=library.install(destination?
        {...destination,version:destination.version+1,designs:[...destination.designs,design()]}:
        {format:accessoryFormat,id:crypto.randomUUID(),version:1,title:title.value,designs:[design()]})
      close()
      window.dispatchEvent(new Event('humanoit-accessories-changed'))
      ctx.notify('已保存到「服装 → 服装库」：'+pack.title+'。')
    }catch(error){status.textContent=error.message}
  },'保存','primary')
  dialog.onkeydown=e=>e.stopPropagation()
  main.append(div('accessory-row',field('设计名称',name),field('佩戴位置',placement),field('侧别',sides)),
    div('accessory-row',tool,field('线条宽度',width),end,loop,undo),canvas,status,
    div('accessory-row',field('色调',color),field('厚度 (mm)',thickness),field('圆度 (%)',roundness)),
    div('accessory-row',field('目标',packs),field('资源包名称',title)),
    div('modal-bottom',button('取消',close,'','secondary'),save))
  render()
  name.select()
}
