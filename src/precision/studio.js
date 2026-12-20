import {Color} from 'three'
import {crownControls,smileControls,enamelControls,dentalPresets,setDentalPreset} from '../head/dental-identity.js'
import {dentalDefaults} from '../portrait/head-properties.js'
import {selectedPreset,faceSettings,allPresets,allExpressionPresets} from '../head/catalog.js'
import {faceSelect} from '../app/face-select.js'
import {names} from '../app/studio-presets.js'
import {eyePlayback} from '../app/eye-playback.js'
import {gazePad,setGaze} from '../app/gaze.js'
import '../app/nixie/widgets.css'
import {bindColors} from '../app/nixie/color.js'
import {stepper} from '../app/nixie/stepper.js'
import {handle} from '../app/nixie/panels.js'
import {navigation} from '../app/nixie/navigation.js'
import {accents} from '../portrait/accents.js'
import './studio.css'
import {download,button,tool,h,div,span,select,clamp,pressed,attr,icon,$} from '../app/ui.js'
import {faceBalance} from './balance/panel.js'
import {createViewport} from './viewport.js'
import {faceDocument,faceJSON,readFaceFile,parseFace,sharedKey,draftKey} from './document.js'
import {groups,curves,definition,locationName,newPoints} from './features.js'
import {appearanceControls} from '../portrait/complexion.js'
import {maxPoints} from '../head/precision.js'
import {anatomyPanel,chooseRegion} from './anatomy-panel.js'

const playback=eyePlayback(()=>stage.canvas,sample=>{
  if(!stage||frame&&sample)return
  if(stage.animateEyes(sample))stage.render()
})
const params=new URLSearchParams(location.search)
const format=x=>+x.toFixed(2)
const tabNames={Points:'特征点',Shape:'造型',Look:'外观',Pose:'表情',Photo:'参考图',Measure:'测量'}
const groupNames={Eyes:'眼睛',Brows:'眉毛',Nose:'鼻子',Lips:'嘴唇',Contour:'轮廓',Ears:'耳朵'}
const lookGroupNames={Skin:'皮肤',Eyes:'眼睛',Brows:'眉毛',Lips:'嘴唇',Nails:'指甲',Makeup:'妆容'}
const shapeGroupNames={Proportions:'比例',Brows:'眉毛',Eyes:'眼睛',Nose:'鼻子',Cheeks:'脸颊',Mouth:'嘴部',Ears:'耳朵','Jaw and chin':'下颌与下巴'}
const lookFieldNames={hair:'发型',light:'光线',lashes:'睫毛'}
const hairNames={bun:'发髻',crop:'短发',none:'无'}
const lightNames={daylight:'日光',nocturne:'夜境',sand:'沙色',graphite:'石墨',softbox:'柔光箱'}
const dentalPresetNames={Natural:'自然','Front pair':'前牙双颗',Spaced:'稀疏',Pointed:'尖牙',Uneven:'不齐',Rounded:'圆润'}
const angleNames={Front:'正面','¾':'¾',Profile:'侧面',Reverse:'反向侧面'}
const root=$('#app')
const host=div('viewport'),overlay=div('overlay'),panel=div('controls'),context=div('context'),tools=div('tools')
const title=attr(h('input','name'),{'aria-label':'脸型名称',maxlength:100})
const preview=div('preview'),status=attr(div('status'),{role:'status'})
let timeout
function notify(message){status.textContent=message;clearTimeout(timeout);timeout=setTimeout(()=>status.textContent='',3800)}
const initialPhoto=()=>({url:'',x:0,y:0,scale:1,angle:0,opacity:.5})
const photos=[initialPhoto(),initialPhoto()]
const img=h('img','reference')
img.alt=''
const slot=()=>photos[Math.abs(view.yaw)>.9?1:0]
let gizmo,stage,head,view,doc,tab='Points',group='Eyes',active=3896,mirror=true,visible=true,add=false,clay=false,expression='',align=false,drag,baseline=false
let balance,proposal
let undo=[],redo=[],previous,frame=0,dirty=true
const layer=()=>doc.head.precision
const pair=id=>head.mirrorVertex(id)
const value=id=>layer().points[id]??[0,0,0,definition.get(id)?.r??definition.get(pair(id))?.r??22]
function write(id,v){
  const other=pair(id),same=other===id
  const p=layer().points
  if(Object.keys(p).length+Number(!p[id])+Number(mirror&&!same&&!p[other])>maxPoints){notify('已达到特征点上限');return}
  const [x,y,z,r]=v.map(format)
  p[id]=[mirror&&same?0:x,y,z,r]
  if(mirror&&!same)p[other]=[-x,y,z,r]
}
function forget(){
  delete layer().points[active]
  if(mirror)delete layer().points[pair(active)]
  if(!definition.has(active)&&!definition.has(pair(active)))active=groups[group][0][0]
}
function checkpoint(){
  const next=JSON.stringify(doc)
  if(next!==previous){
    if(previous){undo.push(previous);if(undo.length>80)undo.shift()}
    redo=[];previous=next;localStorage.setItem(draftKey,next)
  }
  $('#undo').disabled=!undo.length;$('#redo').disabled=!redo.length
}
function travel(back){
  const list=back?undo:redo
  if(!list.length)return
  ;(back?redo:undo).push(previous)
  previous=list.pop();doc=JSON.parse(previous);header()
  localStorage.setItem(draftKey,previous)
  update()
}
function update(){checkpoint();title.value=doc.name;inspector();paint()}
function paint(shape=true){
  dirty||=shape
  if(frame)return
  frame=requestAnimationFrame(()=>{
    frame=0
    if(dirty)stage.fit(proposal?{...doc,head:proposal}:baseline?{...doc,head:{...doc.head,precision:null,anatomy:null}}:doc,expression,clay)
    dirty=false
    stage.render()
    gizmo.update()
    draw()
    if(tab==='Measure')drawMeasures()
  })
}
function draw(){
  const {height,yaw,x,y}=view
  const px=host.clientHeight/height
  const photo=slot()
  img.hidden=!photo.url
  if(photo.url){
    if(img.src!==photo.url)img.src=photo.url
    img.style.width=photo.scale*px+'px'
    img.style.opacity=photo.opacity
    img.style.transform='translate(-50%,-50%) translate('+((photo.x+x)*px)+'px,'+((photo.y-y)*px)+'px) rotate('+photo.angle+'deg)'
  }
  overlay.replaceChildren()
  if(tab==='Shape'&&balance.active&&!baseline){
    balance.refresh()
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
    svg.innerHTML=balance.overlay(stage.project,stage.positions)
    overlay.append(svg)
  }
  host.classList.toggle('pick',add||align)
  if(!visible||baseline||tab!=='Points')return
  const ids=new Set()
  const project=id=>stage.project(id)
  const show=id=>Math.abs(yaw)<.68||id===pair(id)||id===active||
    (yaw>0?definition.has(id):definition.has(pair(id)))
  for(const [id] of groups[group])for(const v of [id,pair(id)])if(show(v))ids.add(v)
  for(const key of Object.keys(layer().points))if(!definition.has(+key)&&!definition.has(pair(+key)))ids.add(+key)
  ids.add(active)
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
  for(const row of curves[group])for(const side of [0,1]){
    const path=document.createElementNS(svg.namespaceURI,'polyline')
    const line=row.map(v=>side?pair(v):v)
    if(!line.every(v=>ids.has(v)))continue
    path.setAttribute('points',line.map(v=>project(v).join(',')).join(' '))
    svg.append(path)
  }
  overlay.append(svg)
  const [cx,cy]=project(active),r=value(active)[3]*px
  const ring=div('radius')
  Object.assign(ring.style,{left:cx+'px',top:cy+'px',width:r*2+'px',height:r*2+'px'})
  overlay.append(ring)
  for(const id of ids){
    const [u,v]=project(id),point=layer().points[id]
    const dot=div('point'+(point?point.slice(0,3).some(Boolean)?' changed':' fixed':'')+(id===active?' selected':''))
    dot.dataset.vertex=id;dot.title=locationName(head,id)
    dot.style.left=u+'px';dot.style.top=v+'px';overlay.append(dot)
  }
}
function line(label,get,set,min,max,step=1,unit='',id=''){
  function finish(){
    if(tab==='Shape'&&balance.auto&&previous&&id){
      if(balance.follow(JSON.parse(previous).head,id)){
        for(const field of panel.querySelectorAll('.field'))field.sync?.()
        paint()
      }
    }
    checkpoint()
  }
  const slider=attr(h('input'),{type:'range',min,max,step,'aria-label':label})
  const number=attr(h('input'),{type:'number',min,max,step:'any','aria-label':label+' 数值'})
  const field=stepper(slider,number,span('u',unit),label,d=>{
    slider.value=+slider.value+d*step
    input(slider);finish()
  })
  number.onfocus=()=>number.select()
  slider.className='track'
  const sync=()=>{
    slider.value=get();number.value=format(+get())
    field.style.setProperty('--amount',(max===min?50:100*(slider.value-min)/(max-min))+'%')
  }
  sync()
  const input=(el)=>{if(id.startsWith('point')){visible=true;baseline=false}set(clamp(+el.value,min,max));sync();paint()}
  slider.oninput=()=>input(slider)
  slider.onchange=finish
  number.onchange=()=>{input(number);finish()}
  number.onkeydown=e=>{if(e.key==='Enter')number.blur()}
  const row=div('field',div('row',span('',label),field))
  row.sync=sync
  if(id)row.dataset.control=id
  return row
}
const caption=t=>h('h3','',t)
function pointPanel(){
  const features=div('groups')
  for(const name of Object.keys(groups))features.append(pressed(button(groupNames[name]??name,()=>{
    group=name;active=groups[name][0][0];visible=true;baseline=false;inspector();paint(false)
  }),name===group))
  const options=[...new Set([...groups[group].flatMap(([v])=>[v,pair(v)]),...Object.keys(layer().points).map(Number),active])]
  const pick=select('特征点',options.map(i=>[i,locationName(head,i)]),active,id=>{active=+id;visible=true;baseline=false;inspector();paint()})
  const actions=div('actions',
    pressed(button('镜像',()=>{mirror=!mirror;inspector()},'FlipHorizontal2'),mirror),
    button('固定',()=>{visible=true;write(active,[0,0,0,value(active)[3]]);update()},'Pin'),
    button('清除',()=>{forget();update()},'RotateCcw'))
  panel.append(caption('五官'),features,caption('控制点'),pick,actions)
  for(const [i,label] of ['水平','垂直','深度','半径'].entries()){
    panel.append(line(label,()=>value(active)[i],v=>{const p=value(active).slice();p[i]=v;write(active,p)},i===3?4:-20,i===3?90:20,i===3?1:.05,'mm','point'+i))
  }
  panel.append(div('hint','拖动圆点可重塑面部。按住 Shift 拖动可调整深度。“固定”会将点保持在原始位置，“清除”会移除其约束。'),
    caption('细节图层 · '+Object.keys(layer().points).length+' / '+maxPoints+' 个点'),
    line('强度',()=>100*layer().strength,x=>layer().strength=x/100,0,100,1,'%'),
    button('清除图层',()=>{layer().points={};active=groups[group][0][0];update()},'Trash2','wide'))
}
function drawMeasures(){
  panel.replaceChildren(caption('距离 · mm'))
  for(const m of stage.measure())panel.append(div('metric',m.label,span('',m.value.toFixed(2))))
  panel.append(div('hint','这些距离会随当前表情变化。如需测量身份特征，请切换到中性表情。'))
}
function inspector(){
  balance?.cancel()
  panel.replaceChildren()
  for(const b of context.children)pressed(b,b.dataset.tab===tab)
  if(tab==='Shape')panel.append(balance.root)
  if(tab==='Points')pointPanel()
  function eyeTools(side){
    const target=gazePad(()=>doc.head.expression,(x,y,phase)=>{
      if(expression){expression='';refreshPreview()}
      setGaze(doc.head,x,y)
      if(phase!=='drag')checkpoint()
      paint()
    })
    const label=side==='Both'?'对焦双眼':side==='Left'?'对焦左眼':'对焦右眼'
    panel.append(target.root,playback.control,button(label,()=>frameEyes(side),'Focus','wide'))
  }
  function dentalTools(enter=false){
    if(enter){expression='smile';refreshPreview();frameMouth();return}
    const model=doc.head
    const previewBar=div('groups')
    const selectPose=pose=>{
      expression=pose;refreshPreview()
      for(const b of previewBar.children)pressed(b,b.dataset.pose===pose)
      paint()
    }
    for(const [name,pose] of [['检查','teeth'],['微笑','smile'],['大笑','laugh']]){
      const b=pressed(button(name,()=>selectPose(pose)),expression===pose)
      b.dataset.pose=pose;previewBar.append(b)
    }
    const adjust=(c,read,write)=>line(c.label,()=>read()?.[c.id]??0,v=>write(c.step===1?Math.round(v):v),
      c.min,c.max,c.step,'','dental-'+c.id)
    const smileField=c=>adjust(c,()=>model.smileStyle,v=>{
      if(!['smile','laugh'].includes(expression))selectPose('smile')
      ;(model.smileStyle??={})[c.id]=v
    })
    const toothField=c=>adjust(c,()=>model.teeth,v=>{
      const teeth=model.teeth??={}
      if(c.id==='variation')delete teeth.variant
      teeth[c.id]=v
    })
    const material=()=>doc.look.creatorDental??dentalDefaults
    function set(key,value){doc.look.creatorDental={...material(),[key]:value}}
    function tint(key,label){
      const input=attr(h('input'),{type:'color','aria-label':label})
      input.value='#'+new Color(...material()[key]).getHexString()
      input.oninput=()=>{set(key,[...new Color(input.value).toArray(),1]);paint()}
      input.onchange=checkpoint
      return div('row colour',label,input,tool('RotateCcw','重置'+label,()=>{set(key,[1,1,1,1]);update()}))
    }
    const more=h('details','dental',h('summary','','微笑风格'),...smileControls.slice(1).map(smileField),
      button('重置微笑风格',()=>{delete model.smileStyle;update()},'RotateCcw','wide'))
    panel.append(caption('预览'),previewBar,
      div('actions',button('对焦嘴部',frameMouth,'Focus'),button('按当前编辑',()=>selectPose(''))),
      smileField(smileControls[0]),more,caption('牙齿与牙龈'),
      ...enamelControls.map(c=>adjust(c,material,v=>set(c.id,v))),
      div('hint','白度从象牙色过渡到亮白。牙龈色调从红色过渡到粉色。'),
      tint('TeethColor','牙齿颜色'),tint('GumColor','牙龈颜色'),
      caption('牙齿特征'),div('groups',Object.keys(dentalPresets).map(name=>
        button(dentalPresetNames[name]??name,()=>{setDentalPreset(model,name);update()}))),
      ...crownControls.map(toothField),...head.teethControls.filter(c=>['spacing','length','canine','variation'].includes(c.id)).map(toothField),
      button('重置牙齿特征',()=>{setDentalPreset(model,'Natural');update()},'RotateCcw','wide'))
  }
  function jawTools(dental=false){
    if(dental){
      const fold=h('details','dental')
      fold.append(h('summary','','咬合与牙齿'),div('hint','这些设置会同时影响两侧。请在上方选择“牙齿”以查看牙弓。'))
      for(const c of [{id:'jawOpen',label:'张口',min:0,max:1,step:.001,default:0},...head.teethControls]){
        const model=doc.head
        fold.append(line(c.label,()=>model.teeth?.[c.id]??c.default,value=>{
          model.teeth??={}
          if(c.id==='variation')delete model.teeth.variant
          model.teeth[c.id]=value
        },c.min,c.max,c.step,'','teeth-'+c.id))
      }
      fold.append(button('重置牙齿',()=>{doc.head.teeth={};update()},'RotateCcw','wide'))
      panel.append(fold);return
    }
    const actions=div('groups')
    for(const [label,pose] of [['按当前编辑',''],['中性','neutral'],['牙齿','teeth']]){
      actions.append(pressed(button(label,()=>{expression=pose;refreshPreview();inspector();paint()}),expression===pose))
    }
    panel.append(caption('预览'),actions)
  }
  if(tab==='Pose'||(tab==='Shape'&&!anatomyPanel(panel,doc.head,line,inspector,update,eyeTools,jawTools,dentalTools))){
    const pose=tab==='Pose',h=doc.head
    if(pose)panel.append(playback.control)
    const list=pose?head.expressions:head.controls
    if(!pose){
      const blend=h.blend?.global
      const choices={...head.presets,...head.nativePresets}
      const source=Object.keys(choices).find(id=>id!==h.preset&&id!=='neutral')
      if(Array.isArray(blend)&&blend.length===1&&blend[0].preset){
        panel.append(caption('身份混合'),faceSelect('混合来源',choices,blend[0].preset,id=>{blend[0].preset=id;update()}),
          line('混合比例',()=>blend[0].weight*100,v=>blend[0].weight=v/100,0,100,1,'%'))
      }else if(!blend&&source)panel.append(button('混合另一张脸',()=>{h.blend??={};h.blend.global=[{preset:source,weight:0}];update()},'Blend','wide'))
    }
    const field=pose?'expression':'values'
    const values=h[field]??={}
    if(typeof values==='string')h[field]={...allExpressionPresets[values]?.values}
    const defaults=pose?{}:allPresets[h.preset]?.values
    let last=''
    panel.append(button(pose?'重置表情':'重置造型滑块',()=>{h[field]={};if(pose)expression='';refreshPreview();update()},'RotateCcw','wide'))
    for(const c of list){
      if(last!==c.group){last=c.group;panel.append(caption(shapeGroupNames[last]??last))}
      panel.append(line(c.label,()=>h[field][c.id]??defaults?.[c.id]??0,v=>{
        if(pose&&expression){expression='';refreshPreview()}
        h[field][c.id]=v
      },c.min,c.max,c.step,'',c.id))
      if(pose&&c.id==='smile')panel.append(line('微笑压缩',()=>h.smileCompression??0,v=>h.smileCompression=v,0,100,1,'%'))
    }
  }
  if(tab==='Look'){
    const l=doc.look
    panel.append(caption('预览身体'),select('预览身体',{anchor:'中性',asian:names.asian},doc.previewBody??'anchor',v=>{
      if(v==='asian')doc.previewBody=v
      else delete doc.previewBody
      checkpoint();paint()
    }))
    for(const [k,options] of [['hair',['bun','crop','none'].map(id=>[id,hairNames[id]??id])],['light',['daylight','nocturne','sand','graphite','softbox'].map(id=>[id,lightNames[id]??id])],['lashes',[{id:'none',label:'无'},...head.lashes]]]){
      const target=k==='lashes'?doc.head:l
      panel.append(caption(lookFieldNames[k]??k),select(lookFieldNames[k]??k,options,target[k]??'default',v=>{target[k]=v;checkpoint();paint()}))
    }
    let last=''
    panel.append(caption('预览光照'),
      line('漫射扩散',()=>l.portraitScatter,v=>l.portraitScatter=v,0,100),
      line('对比度',()=>l.portraitContrast,v=>l.portraitContrast=v,0,100),
      line('主光角度',()=>l.portraitAngle,v=>l.portraitAngle=v,-90,90,1,'°'))
    for(const c of [{id:'skin',label:'皮肤',type:'color',group:'Skin'},{id:'hairColor',label:'头发',type:'color',group:'Skin'},...appearanceControls,...accents.map(c=>({...c,group:"Makeup"}))]){
      if(c.group==='Nails')continue
      if(last!==c.group){last=c.group;panel.append(caption(lookGroupNames[last]??last))}
      if(c.type==='color'){
        const input=attr(h('input'),{type:'color','aria-label':c.label})
        input.value=l[c.id];input.oninput=()=>{l[c.id]=input.value;paint()};input.onchange=checkpoint
        panel.append(div('row colour',c.label,input))
      }else panel.append(line(c.label,()=>l[c.id],v=>l[c.id]=v,0,100))
    }
  }
  if(tab==='Measure')drawMeasures()
  if(tab==='Photo'){
    panel.append(caption('3D 参考图'),button('从 GLB 或 OBJ 拟合',()=>file('.glb,.obj',async f=>{
      const {fitDialog}=await import('./solve/panel.js')
      fitDialog(f,structuredClone(doc),head.direct,result=>{
        doc.head=result;expression='';baseline=align=add=false
        header();update();notify('已应用曲面拟合。撤销可恢复之前的造型。')
      })
    }),'ScanFace','wide'),div('hint','将可编辑的造型滑块拟合到本地头部网格，并保留当前表情与外观。'))
    const p=slot()
    panel.append(caption(p===photos[0]?'正面参考图':'侧面参考图'),
      button('选择图片',()=>file('image/*',async f=>{
        if(p.url.startsWith('blob:'))URL.revokeObjectURL(p.url)
        Object.assign(p,initialPhoto(),{url:URL.createObjectURL(f),scale:view.height*.85})
        align=true;inspector();paint(false)
      }),'Image','wide'),
      div('hint','正面与侧面参考图需分别设置。可在人像上方切换视角。图片仅保留在当前标签页中。'))
    if(p.url)panel.append(pressed(button('对齐图片',()=>{align=!align;inspector();paint(false)},'Move','wide'),align),
      div('hint','对齐时拖动可定位，滚轮可缩放。拖动导航球可环绕观察。'),
      line('不透明度',()=>p.opacity*100,x=>p.opacity=x/100,0,100,1,'%'),
      line('图片宽度',()=>p.scale,x=>p.scale=x,10,8000,.5,'mm'),
      line('旋转角度',()=>p.angle,x=>p.angle=x,-180,180,.1,'°'),
      button('移除图片',()=>{if(p.url.startsWith('blob:'))URL.revokeObjectURL(p.url);Object.assign(p,initialPhoto());align=false;inspector();paint(false)},'Trash2','wide'))
    panel.append(caption('相机'),line('水平旋转',()=>view.yaw*180/Math.PI,x=>view.yaw=x*Math.PI/180,-100,100,.1,'°'),
      line('垂直俯仰',()=>view.pitch*180/Math.PI,x=>view.pitch=x*Math.PI/180,-45,45,.1,'°'),
      line('滚转',()=>view.roll*180/Math.PI,x=>view.roll=x*Math.PI/180,-45,45,.1,'°'))
  }
  bindColors(panel)
  tools.replaceChildren(
    playback.quick,
    pressed(tool('Waypoints','显示特征点',()=>{if(tab!=='Points'){tab='Points';visible=true;align=false}else visible=!visible;inspector();paint(false)}),visible&&tab==='Points'),
    pressed(tool('Plus','添加表面点',()=>{tab='Points';visible=true;align=false;add=!add;inspector();paint(false);if(add)notify('点击皮肤以添加特征点')}),add),
    pressed(tool('Box','泥塑着色',()=>{clay=!clay;inspector();paint()}),clay),
    pressed(tool('Layers','对比（不带细节图层）',()=>{baseline=!baseline;inspector();paint()}),baseline),
    tool('Focus','适配人像',()=>orient(view.yaw)))
}
function file(accept,cb){
  const el=attr(h('input'),{type:'file',accept})
  el.onchange=async()=>{try{if(el.files[0])await cb(el.files[0])}catch(e){notify(e.message)}}
  el.click()
}
function save(){localStorage.setItem(sharedKey,JSON.stringify(doc));notify('已保存到 Humanoit。请前往「面部 → 精调 → 脸型文件」打开。')}
function refreshPreview(){
  preview.replaceChildren(select('表情预览',[['','按当前编辑'],...Object.entries(head.expressionPresets).map(([k,p])=>[k,p.label])],expression,x=>{expression=x;if(tab==='Shape')inspector();paint()}))
}
function frameMouth(){
  Object.assign(view,{yaw:0,pitch:0,roll:0,x:0,y:63,height:Math.max(58,101*host.clientHeight/host.clientWidth)})
  align=false;paint()
}
function frameEyes(side='Both'){
  const x=side==='Left'?-32:side==='Right'?32:0
  const height=Math.max(x?26:45,(x?49:117)*host.clientHeight/host.clientWidth)
  Object.assign(view,{yaw:0,pitch:0,roll:0,x,y:-9,height})
  align=false
  paint(false)
}
function orient(yaw){
  Object.assign(view,{yaw,height:Math.max(275,205*host.clientHeight/host.clientWidth),pitch:0,roll:0,x:0,y:0})
  align=false;inspector();paint(false)
}
function header(){
  const undoBtn=tool('Undo2','撤销',()=>travel(true)),redoBtn=tool('Redo2','重做',()=>travel(false))
  undoBtn.id='undo';redoBtn.id='redo'
  const open=tool('FileUp','导入脸型',()=>file('.json',async f=>{
    const data=await readFaceFile(f)
    await head.enableCreator()
    doc=parseFace(data,head);expression='';header();update()
  }))
  const exp=tool('Download','导出脸型',()=>download(faceJSON(doc),doc.name+'.face.json','application/json'))
  const brand=div('brand',attr(h('img'),{src:'./humanoit.png',alt:'',width:24,height:24}),'Humanoit',span('','脸型工作室'))
  title.onchange=()=>{doc.name=title.value.trim()||'未命名脸型';update()}
  const preset=faceSelect('基础身份',{...head.presets,...head.nativePresets},selectedPreset(doc.head),v=>{
    if(head.presets[v]?.settings||allPresets[doc.head.recipe]?.settings||allPresets[doc.head.preset]?.settings){
      doc.head=faceDocument(faceSettings(v,doc.head)).head
      baseline=add=false
    }else{
      doc.head.preset=v;doc.head.values={}
    }
    update()
  })
  $('#bar').replaceChildren(brand,title,div('spacer'),undoBtn,redoBtn,open,exp,button('保存脸型',save,'Save','primary'))
  $('#base').replaceChildren(div('base-title',caption('基础身份')),preset)
  refreshPreview()
}
function events(){
  host.oncontextmenu=e=>e.preventDefault()
  host.onpointerdown=e=>{
    if(e.target.closest('button,select,input')||drag)return
    const {left,top}=host.getBoundingClientRect()
    let id=e.target.dataset.vertex
    if(add){
      id=stage.pick(e.clientX-left,e.clientY-top)
      if(id==null)return notify('请在面部选择一个点')
      const added=newPoints(head,layer(),+id,mirror)
      if(Object.keys(added).some(i=>!head.canDetail(+i)))return notify('请选择面部可编辑区域的点。')
      if(Object.keys(layer().points).length+Object.keys(added).length>maxPoints)return notify('已达到特征点上限')
      Object.assign(layer().points,added)
      add=false;baseline=false;active=+id;update()
    }
    if(id!=null){active=+id;inspector()}
    drag={id,x:e.clientX,y:e.clientY,v:value(active).slice(),origin:{...view},photo:{...slot()},depth:e.shiftKey,pan:e.button!==0||(!e.altKey&&e.pointerType!=='touch')}
    host.setPointerCapture(e.pointerId);paint(false)
  }
  host.onpointermove=e=>{
    if(!drag)return
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y,s=view.height/host.clientHeight
    if(drag.id!=null){
      const move=stage.drag(dx,dy,drag.depth)
      write(active,drag.v.map((v,k)=>k===3?v:clamp(v+move[k],-20,20)))
      for(let i=0;i<3;i++)for(const el of panel.querySelectorAll('[data-control="point'+i+'"] input'))el.value=value(active)[i]
    }else if(align){
      slot().x=drag.photo.x+dx*s;slot().y=drag.photo.y+dy*s
    }else if(drag.pan){
      view.x=drag.origin.x+dx*s;view.y=drag.origin.y-dy*s
    }else{
      view.yaw=clamp(drag.origin.yaw-dx*.007,-Math.PI,Math.PI)
      view.pitch=clamp(drag.origin.pitch-dy*.006,-1.4,1.4)
    }
    paint(drag.id!=null)
  }
  host.onlostpointercapture=()=>{if(!drag)return;drag=null;checkpoint();inspector()}
  host.onwheel=e=>{
    e.preventDefault()
    const f=Math.exp(clamp(e.deltaY*.0015,-.3,.3))
    if(align){slot().scale=clamp(slot().scale/f,10,8000);inspector()}
    else{
      const b=host.getBoundingClientRect(),newH=clamp(view.height*f,19,500),delta=(newH-view.height)/b.height
      view.x+=delta*(e.clientX-b.left-b.width*.5);view.y-=delta*(e.clientY-b.top-b.height*.5)
      view.height=newH
    }
    paint(false)
  }
  window.onkeydown=e=>{
    if($('.pg-floating-panel:popover-open'))return
    if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='z'){e.preventDefault();travel(!e.shiftKey)}
    if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='s'){e.preventDefault();save()}
    if(e.key==='Escape'){align=add=baseline=false;inspector();paint()}
  }
  new ResizeObserver(()=>paint(false)).observe(host)
}
async function boot(){
  stage=await createViewport(host);({head,view}=stage)
  balance=faceBalance({
    rig:head,data:stage.data,current:()=>doc.head,look:()=>doc.look,
    front:()=>orient(0,false),
    paint:()=>paint(false),
    apply:head=>{doc.head=head;update()},
    preview:head=>{proposal=head;paint()}
  })
  doc=faceDocument({preset:'neutral'})
  if(['Shape','Photo'].includes(params.get('tab')))tab=params.get('tab')
  if(params.has('region')){chooseRegion(params.get('region'));tab='Shape'}
  try{
    const raw=params.has('from')?localStorage.getItem('forma.face.entry'):localStorage.getItem(draftKey)
    if(raw){await head.enableCreator();doc=parseFace(JSON.parse(raw),head)}
    if(params.has('from'))doc.look.hair='none'
  }catch(e){notify('无法恢复此脸型。'+e.message)}
  const bar=h('header');bar.id='bar'
  const base=div('base');base.id='base'
  host.append(img,overlay)
  const angles=div('angles',...Object.entries({Front:0,'¾':.68,Profile:Math.PI/2,Reverse:-Math.PI/2}).map(([k,y])=>button(angleNames[k]??k,()=>orient(y))))
  // The reference-photo workspace is orthographic to keep overlays registered.
  gizmo=navigation({stage,view:{
    rotate(dx,dy){
      view.yaw=clamp(view.yaw-dx*.009,-Math.PI,Math.PI)
      view.pitch=clamp(view.pitch-dy*.009,-Math.PI/2,Math.PI/2)
      paint(false)
    },
    pan(dx,dy){view.x+=dx*view.height/host.clientHeight;view.y-=dy*view.height/host.clientHeight;paint(false)},
    zoom(f){view.height=clamp(view.height/f,19,500);paint(false)},
    orient(id){
      view.yaw=({left:Math.PI/2,right:-Math.PI/2,back:Math.PI})[id]||0
      view.pitch=id==='top'?-Math.PI/2:id==='bottom'?Math.PI/2:0
      view.roll=0;align=false;inspector();paint(false)
    }
  }})
  const wrap=div('wrap',host,angles,tools,preview,status,gizmo.root,div('instructions','拖动平移  ·  拖动导航球旋转  ·  滚轮缩放'))
  const side=h('aside','',base,context,panel)
  root.replaceChildren(bar,wrap,handle(root,side,false,'face'),side)
  for(const t of ['Points','Shape','Look','Pose','Photo','Measure']){const b=button(tabNames[t]??t,()=>{
    if(['Points','Measure','Photo'].includes(t))playback.set('off')
    tab=t;align=add=false;visible=true;inspector();panel.scrollTop=0;paint(false)
  });b.dataset.tab=t;context.append(b)}
  if(params.has('from'))history.replaceState(null,'',location.pathname)
  events();header();orient(0);update()
  if(params.get('region')==='Eyes')frameEyes()
  if(params.get('region')==='Dental'){expression='smile';refreshPreview();inspector();frameMouth()}
  if(tab==='Shape'&&params.get('balance')==='guides'){
    orient(0,false)
    balance.open()
  }
  playback.set(params.get('motion'))
  if(import.meta.env.DEV)window.faceStudio={stage,get document(){return structuredClone(doc)},load(x){doc=parseFace(x,head);header();update()},orient}
}
boot().catch(e=>{root.textContent=e.message;console.error(e)})
