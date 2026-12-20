import {neckFitControls} from '../survey/neck.js'
import tables from '../epic/tables.js'
import {atlasKey} from '../../services/package-catalog.mjs'
import {nativePack} from '../platform/packages.js'
import {web} from '../platform/host.js'
import {faceMeasurement} from './selection-properties.js'
import {faceLibrary} from "./face-library.js"
import {pairedButton} from './dual-blend.js'
import {alignNeck,blendSources,latestSources,commitBlend,setBlendMode,setFaceBlend,hasLocal,removeBlendStep} from '../head/operations.js'
import {restoreKeys} from './reset.js'
import {featurePanel,lashPanel} from './dental-panel.js'
import {faceBalance} from '../precision/balance/panel.js'
import {anatomy} from '../head/anatomy.js'
import {readStroke,resetStroke} from '../head/strokes.js'
import {gazePad,setGaze} from './gaze.js'
import {pickBrowMotion} from './auto-align/fit-brow-motion.js'
import {ocularControls} from '../head/ocular.js'
import {blendPad} from './blend.js'
import {anatomyRows,precisionPanel,startPrecision,selectPrecision,regionPresets} from './precision-panel.js'
import {h,div,span,button,tool,choose,toggle,select,row,titleRow,info,slider,section,component,groupBy,fmt,clamp,pressed,attr} from './ui.js'
import {allPresets} from '../head/catalog.js'
import {faceSelect} from './face-select.js'
import {setFaceIdentity} from './face-recipe.js'
import {bodyPreset} from './studio-presets.js'
import {activePipeline} from '../studio/preview-pipelines.js'
import {tFaceGroup} from '../i18n/zh-CN.js'
const dimensions=['Horizontal','Vertical','Depth']
const axes=['Pitch','Yaw','Roll']
const axisLabels={Horizontal:'水平',Vertical:'垂直',Depth:'深度',Pitch:'俯仰',Yaw:'偏航',Roll:'翻滚'}
const jawLabels={'Upper jaw':'上颌','Lower jaw':'下颌'}
const toolRegionLabels={Skeleton:'骨骼',Tissue:'软组织',Brows:'眉形'}
// Older studio documents can still contain values outside the UI.
const scaleControl={id:'scale',label:'头部缩放',min:.8,max:1.3,step:.01,default:1,unit:'×'}
const faceDelta={id:'detailScale',label:'全局增量',min:0,max:1,step:.01,default:1}
const labelFor=v=>v.replace(/([a-z])([A-Z])/g,'$1 $2').replace(/_/g,' ')
const shape=s=>s.head

export function headPanel(ctx){
  const head=ctx.body.head
  if(!head)return info('加载 Creator 身体后才能使用面部工具。')
  const set=(key,value,refresh=true)=>ctx.edit(s=>s.head[key]=value,'commit',{panel:refresh})
  const creatorHead=(open=false)=>section(ctx,'头部参数',[
    component(ctx,faceDelta,shape,{ends:true}),
    component(ctx,scaleControl,shape,{ends:true,inspect:true}),
    button('重置头部参数',()=>ctx.edit(s=>{
      // Reset replaces the identity and clears from-body residuals.
      // The evaluator, landmark layout and current expression stay in place.
      const old=s.head
      setFaceIdentity(s,'neutral')
      for(const k of ['detailScale','hfVariant','hfStrength','hfRegions','hfIterations','symmetry','added','removed','pins',
        'pairedLayout','markerSize','markerSpeed','bounds','hideDuringDrag','regularization','threshold','stabilize'])
        if(Object.hasOwn(old,k))s.head[k]=old[k]
    },'commit',{panel:true}),'RotateCcw','secondary fill','使用默认面部，并保留身体与头部缩放'),
    button('将颈部对齐到身体',async()=>{
      if(!head.direct)await ctx.task('正在准备颈部对齐…',()=>head.enableCreator())
      if(head.direct)ctx.edit(s=>alignNeck(s.head,ctx.pending.s.head),'commit',{panel:true})
    },'Link2','secondary fill','恢复默认颈部补片，并使其贴合当前身体')
  ],open)
  const manipulators=()=>section(ctx,'操控器',[
    component(ctx,{id:'markerSize',label:'尺寸',min:0,max:5,step:.05,default:1},shape),
    component(ctx,{id:'markerSpeed',label:'速度',min:.01,max:1,step:.01,default:.2},shape),
    toggle('拖动时隐藏其他',ctx.s.head.hideDuringDrag!==false,v=>set('hideDuringDrag',v))
  ])
  const sym=()=>toggle('对称',ctx.s.head.symmetry,v=>set('symmetry',v))
  const all={...head.presets,...head.nativePresets}
  if(ctx.s.head.preset?.startsWith('dna:'))all[ctx.s.head.preset]={label:ctx.s.attachments.face?.name||'导入的身份'}
  const grouped=(list,fn,limit=2)=>Object.entries(groupBy(list)).map(([group,controls],i)=>
    section(ctx,tFaceGroup(group),controls.map(fn),i<limit))
  if(ctx.sub==='Shape'||ctx.sub==='Precision'){
    const balance=ctx.balance??=faceBalance({
      rig:head,data:ctx.body,current:()=>ctx.s.head,
      look:()=>({...ctx.s.look,frame:-.5*(ctx.model?.values?.[28]??1.7)}),
      front:()=>ctx.dom.references.active?ctx.dom.references.showFaces('Front'):ctx.focus('head',false),
      paint:()=>ctx.dom.references.active?ctx.stage.render():ctx.guides.paint(),
      apply:head=>ctx.edit(s=>{s.head=head}),
      preview:proposal=>{
        // The pose evaluator shares vertex buffers across calls. Evaluate
        // the authored state again on release to restore those buffers.
        if(proposal)ctx.stage.update(ctx.fitIdentity(false,{...ctx.s,head:proposal}),ctx.s.look,false)
        else ctx.draw()
        ctx.guides.paint()
      }
    })
    ctx.watch(balance.refresh)
    const shapeEdit=(id,phase,write)=>ctx.edit(s=>{
      write(s)
      if(phase!=='drag')balance.follow(ctx.pending.s.head,id)
    },phase)
    const shapeRow=c=>{
      const initial=()=>allPresets[ctx.s.head.preset]?.values?.[c.id]??0
      return slider(ctx,c,()=>ctx.s.head.values[c.id]??initial(),(v,p)=>shapeEdit(c.id,p,s=>s.head.values[c.id]=v),{
        inspect:true,aria:tFaceGroup(c.group)+' '+c.label,saved:s=>s.head.values[c.id]??allPresets[s.head.preset]?.values?.[c.id]??0,
        restore:base=>ctx.edit(s=>{
          if(base.head.preset===s.head.preset&&base.head.values[c.id]==null)delete s.head.values[c.id]
          else s.head.values[c.id]=base.head.values[c.id]??allPresets[base.head.preset]?.values?.[c.id]??0
        })})
    }
    if(ctx.sub==='Precision')return precisionPanel(ctx,balance,shapeEdit,shapeRow)
    if(ctx.tab==='Eyes'){
      const side=ctx.eyeSelection[0].toUpperCase()+ctx.eyeSelection.slice(1)
      const {apply,presets}=regionPresets(ctx,'Eyes',side)
      const rows=controls=>anatomyRows(ctx,controls,shapeEdit,side)
      return div('eye-shape',
        div('pad stack',titleRow('眼睑预设',button('默认眼睑',()=>apply({}),'RotateCcw','link')),div('chip-grid',presets)),
        section(ctx,'眼球',rows(ocularControls.slice(0,4)),true),
        section(ctx,'眼睑与褶皱',rows(ocularControls.slice(4)),true),
        section(ctx,'眼型 · 双侧',head.controls.filter(c=>c.group==='Eyes').map(shapeRow),true),
        lashPanel(ctx))
    }
    const neckRows=neckFitControls.map(control=>{
      const read=s=>s.head.neckFit?.[control.id]??0
      return slider(ctx,control,()=>read(ctx.s),(value,phase)=>ctx.edit(s=>{
        const fit=s.head.neckFit??={}
        if(value)fit[control.id]=value
        else delete fit[control.id]
        if(!Object.keys(fit).length)delete s.head.neckFit
      },phase,{neck:true}),{saved:read})
    })
    function changeHead(id){
      ctx.edit(s=>setFaceIdentity(s,id),'commit',{panel:true})
    }
    const restore=button('恢复原始头部',()=>changeHead(ctx.file?.faceId||bodyPreset(ctx.s.preset)?.face||'neutral'),'RotateCcw','secondary fill')
    const shortcuts=div('face-shortcuts',
      button('眼睛与眼睑',()=>ctx.switchTab('Eyes',false,'Shape'),'','secondary','分别调整双眼'),
      button('眉毛',()=>{ctx.tabs.Hair='Brows & lashes';ctx.switchTab('Hair')},'','secondary','编辑眉毛和睫毛'),
      button('嘴唇',()=>selectPrecision(ctx,'Lips'),'','secondary','调整嘴唇'))
    const frameTools=div('face-shortcuts',...['Skeleton','Tissue','Brows'].map(region=>
      button(toolRegionLabels[region]??region,()=>selectPrecision(ctx,region),'','secondary')))
    const panel=div('param-body',
      faceLibrary(ctx),
      div('pad stack',balance.root,frameTools,shortcuts,
        button('表面平滑',()=>{startPrecision(ctx,'Smooth');ctx.switchSub('Precision')},'Brush','secondary fill','直接在面部平滑或恢复局部区域')),
      section(ctx,'颈部贴合',neckRows,true),
      creatorHead(true),
      section(ctx,'附加造型控制',[
        ...(Object.keys(head.nativePresets??{}).length||ctx.s.head.preset?.startsWith('dna:')?
          [faceSelect('来源身份',{'':'请选择来源身份…',...all},'',changeHead)]:[]),
        restore,
        component(ctx,{id:'neckInfluence',label:'面部对颈部的影响',min:0,max:1,step:.01,default:1},shape),
        component(ctx,{id:'globalDelta',label:'身份强度',min:0,max:2,step:.01,default:1,unit:'×'},shape)
      ],true))
    const pairedRows=controls=>anatomyRows(ctx,controls,shapeEdit)
    panel.append(section(ctx,'眼球与眼睑',[
      button('虹膜颜色与纹理',()=>ctx.switchTab('Eyes',false,'Iris'),'Palette','secondary fill'),
      button('眼型与眼睑',()=>ctx.switchTab('Eyes',false,'Shape'),'Focus','secondary fill'),
      button('视线与眨眼',()=>ctx.switchTab('Eyes',false,'Motion'),'Eye','secondary fill')]))
    for(const key of ['Upper jaw','Lower jaw']){
      panel.append(section(ctx,jawLabels[key]??key,[button('分别编辑两侧',()=>selectPrecision(ctx,key),'SlidersHorizontal','secondary fill'),...pairedRows(anatomy[key])],false))
    }
    const region=ctx.reliefRegion||head.gizmos[0].id
    if(head.reliefCount)panel.append(section(ctx,'表面浮雕',[
      component(ctx,{id:'hfVariant',label:'浮雕变体',min:0,max:head.reliefCount,step:1,default:0},shape,{ends:true}),
      component(ctx,{id:'hfStrength',label:'纹理位置偏移',min:0,max:1,step:.01,default:1},shape),
      select('浮雕区域',head.gizmos,region,id=>{ctx.reliefRegion=id;ctx.panel(true)}),
      component(ctx,{id:region,label:'区域强度',min:0,max:1,step:.01,default:1},s=>s.head.hfRegions),
      info('变体 0 会关闭浮雕。选择带编号的变体可为面部叠加精细的表面细节。')
    ],false))
    panel.append(...grouped(head.controls.filter(c=>c.group!=='Eyes'),shapeRow))
    return panel
  }
  if(ctx.sub==='Expression'){
    const anime=ctx.s.look.animeFace&&activePipeline(ctx.s.look).id==='anime'
    const presets=div('chip-grid')
    for(const [id,e] of Object.entries(head.expressionPresets)){
      if(anime&&!['neutral','smile','laugh','surprise','blink'].includes(id))continue
      const b=button(e.label,()=>ctx.edit(s=>{s.head.expression={...e.values};s.head.rawExpression={}},'commit',{panel:true}),'','chip')
      b.dataset.id=id;presets.append(b)
      ctx.watch(()=>pressed(b,JSON.stringify(ctx.s.head.expression)===JSON.stringify(e.values)&&!Object.keys(ctx.s.head.rawExpression).length))
    }
    const target=gazePad(()=>ctx.s.head.expression,(x,y,phase)=>ctx.edit(s=>setGaze(s.head,x,y),phase))
    ctx.watch(target.refresh)
    if(anime){
      const supported=['blink','blinkL','blinkR','squint','browRaise','smile','purse','jawOpen']
      return div('param-body',div('pad stack',titleRow('动漫面部绑定'),presets,target.root,ctx.eyes.control,
        info('这些表情用于驱动全身视图中插画风格的面部。')),
        grouped(head.expressions.filter(c=>supported.includes(c.id)),c=>component(ctx,c,s=>s.head.expression),4))
    }
    const anatomySetup=info(web&&!nativePack()?'请将面部解剖模型添加到所选文件夹，或通过 Companion 打开编辑器。':'上面部软组织模拟需要面部解剖模型。')
    const install=button('设置面部解剖',async()=>{
      install.disabled=true
      try{
        const {ensureModel}=await import('./package-install.js')
        if(await ensureModel('anatomy'))anatomySetup.textContent='面部解剖模型已验证。保存并重新加载后即可使用。'
      }catch(e){anatomySetup.textContent=e.message}
      finally{install.disabled=false}
    },'Download','secondary fill')
    const panel=div('param-body',div('pad stack',titleRow('预览表情'),presets,target.root,ctx.eyes.control),
      section(ctx,'眉毛运动',!tables[atlasKey]?[anatomySetup,...(web&&!nativePack()?[]:[install])]:[
        toggle('模拟上面部软组织',ctx.s.head.tissue===true,v=>set('tissue',v)),
        info(ctx.s.head.tissue===true?'皱眉、疑问和眉部肌肉滑块会收缩皮肤下方的软组织。直接绑定控制仍然移动关节。':'眉部肌肉驱动关节绑定。启用软组织模拟后可表现肌肉收缩与滑动。'),
        button('检查解剖结构',async()=>{
          const {tissueView}=await import('./tissue-view.js')
          tissueView(ctx)
        },'Bone','secondary fill'),
        button('从照片拟合眉毛运动',()=>pickBrowMotion(ctx),'Image','secondary fill'),
        info('请使用中性的正面参考图，然后选择同一张脸在同一角度做出表情的第二张照片。拟合后会启用软组织模拟。')
      ],true),
      grouped(head.expressions,c=>component(ctx,c,s=>s.head.expression,{aria:tFaceGroup(c.group)+' '+c.label})))
    const raw=head.rawControls
    const key=raw.includes(ctx.rawKey)?ctx.rawKey:raw[0];ctx.rawKey=key
    const index=raw.indexOf(key)
    const direct=select('绑定控制',raw.map(k=>[k,labelFor(k)]),key,k=>{ctx.rawKey=k;ctx.panel(true)})
    const ctrl=slider(ctx,{label:'激活度',min:0,max:1,step:.01},()=>ctx.s.head.rawExpression[key]??ctx.model.head?.raw?.[index]??0,(v,p)=>ctx.edit(s=>s.head.rawExpression[key]=v,p),{
      saved:s=>s.head.rawExpression[key],current:s=>s.head.rawExpression[key],
      restore:base=>ctx.edit(s=>{
        if(base.head.rawExpression[key]==null)delete s.head.rawExpression[key]
        else s.head.rawExpression[key]=base.head.rawExpression[key]
      })})
    panel.append(section(ctx,'原始绑定控制',[direct,ctrl,button('清除覆盖值',()=>set('rawExpression',{}),'RotateCcw','secondary')]))
    return panel
  }
  if(ctx.sub==='Features')return featurePanel(ctx)
  if(ctx.sub==='Measure'){
    const table=div('read-table')
    for(const m of head.measure(ctx.model)){
      const value=span('number')
      const b=h('button','read-row',span('metric-name',m.label),value)
      ctx.watch(()=>{value.textContent=fmt(head.measure(ctx.model).find(x=>x.id===m.id)?.value,2)+' mm';pressed(b,ctx.gauge===m.id)})
      b.onclick=()=>{
        ctx.gauge=ctx.gauge===m.id?null:m.id
        ctx.inspector.select(ctx.gauge==null?null:faceMeasurement(ctx,m))
        ctx.repaint()
      }
      table.append(b)
    }
    return div('pad stack',titleRow('标志点距离'),info('选择一项距离即可显示对应的两个标志点。测量值会跟随当前表情变化。'),table)
  }
  const sculpt=ctx.sub==='Sculpt',blending=ctx.sub==='Blend'
  const list=sculpt?head.markers(ctx.s.head):head.gizmos
  const selected=list.find(x=>x.id===ctx.marker)||list.find(x=>x.vertex===17088||x.id==='nose')||list[0]
  ctx.marker=selected?.id
  const panel=div('param-body')
  const upper=div('pad stack',div('split',sym(),toggle('标记',ctx.markers,v=>{ctx.markers=v;ctx.repaint()})))
  if(sculpt){
    const add=pressed(button(ctx.adding?'在网格上选择':'添加标记',()=>{ctx.adding=!ctx.adding;ctx.panel(true)},'Plus','secondary small'),ctx.adding)
    const restore=button('恢复',()=>ctx.edit(s=>{s.head.added=[];s.head.removed=[];s.head.pins=[];s.head.edits={};s.head.strokes={};for(const step of s.head.appliedBlends||[])if(step.strokes)step.strokes={};s.head.pairedLayout=true},'commit',{panel:true}),'RotateCcw','secondary small')
    upper.append(div('split',add,restore))
    if(!head.direct)upper.append(button('加载 Creator 求解器',()=>ctx.prepareSculpt(),'RefreshCw','secondary small'))
  }
  const choices=list.map(x=>[x.id,x.label]).sort((a,b)=>a[1].localeCompare(b[1]))
  if(blending)choices.unshift(['global','整个头部'])
  if(blending&&ctx.globalBlend)ctx.marker='global'
  upper.append(select(sculpt?'标志点':'区域',choices,ctx.marker,id=>ctx.selectMarker(id,true)))
  if(!sculpt&&!blending)upper.append(choose('操控器模式',[['screen','屏幕'],['move','移动'],['rotate','旋转'],['scale','缩放']],ctx.faceTool||'screen',v=>{ctx.faceTool=v;ctx.panel(true);ctx.repaint()}))
  if(!blending)upper.append(info(sculpt?
    '按住 Ctrl 点击可添加或移除一组标志点。按住 Shift 拖动可调整深度。按住 Alt 点击可固定一个点。':
    'Q 切换屏幕，W 移动，E 旋转，R 缩放。'+(!ctx.faceTool||ctx.faceTool==='screen'?'按住 Shift 拖动可调整深度。':'选择一个区域并拖动手柄。')))
  panel.append(upper)
  if(blending){
    const id=ctx.marker
    const current=(s=ctx.s)=>blendSources(s.head,id)
    const h=ctx.s.head
    const blend=div('pad stack',titleRow('混合模式'),choose('头部混合模式',[['both','两者'],['proportions','比例'],['features','五官']],h.blendMode,
      v=>ctx.edit(s=>setBlendMode(s.head,id,v),'commit',{panel:true})))
    const apply=(items,phase='commit',redraw=true,restart=false)=>ctx.edit(s=>{
      setFaceBlend(s.head,ctx.pending.s.head,id,items,{restart})
    },phase,{panel:redraw})
    ctx.blendDrag=null
    const previous=latestSources(h)
    const available=Object.keys(all).filter(k=>k!==h.preset&&k!=='neutral')
    const defaultKeys=available.slice(0,3)
    const donors=current().length?current():previous.length?previous:defaultKeys.map(preset=>({preset,weight:0}))
    if(donors.length){
      const labels=donors.map(v=>all[v.preset]?.label||allPresets[v.preset]?.label||v.preset.replace(/^ue:/,''))
      const read=()=>current().map(v=>v.weight)
      const move=(w,p)=>apply(current().map((x,i)=>({...x,weight:w[i]||0})),p,false)
      // Viewport gestures are relative to the complete face on press. The
      // inspector pad edits the current preview weights until Apply blend.
      ctx.blendDrag={labels,keys:donors.map(d=>d.preset),read,
        cancel:()=>{if(ctx.pending)ctx.edit(s=>{s.head=structuredClone(ctx.pending.s.head)},'end',{panel:true})},apply:(w,p)=>p==='end'?ctx.edit(()=>{},'end',{panel:true}):
        apply(donors.map((x,i)=>({...x,weight:w[i]||0})),p,false,true)}
      if(current().length)blend.append(blendPad(ctx,labels,read,move))
      else if(previous.length)blend.append(button('使用上次的来源',()=>apply(donors),'Blend','secondary fill'))
    }
    current().forEach((op,i)=>{
      const change=(diff,phase,redraw)=>apply(current().map((x,j)=>j===i?{...x,...diff}:x),phase,redraw)
      const source=faceSelect('来源面部 '+(i+1),all,op.preset,v=>change({preset:v}))
      blend.append(div('split',source,tool('X','移除来源 '+(i+1),()=>apply(current().filter((_,j)=>j!==i)))),
        slider(ctx,{label:'影响度',min:0,max:1,step:.01},()=>current()[i]?.weight??0,(v,p)=>change({weight:v},p,false),{saved:s=>current(s)[i]?.weight??0}))
    })
    const next=available.find(k=>!current().some(r=>r.preset===k))
    if(current().length<3&&next){
      blend.append(button('添加来源',()=>apply([...current(),{preset:next,weight:.4}]),'Plus','secondary fill'))
    }
    if(!current().length&&defaultKeys.length===3)blend.append(button('使用三个预设',()=>{
      apply(defaultKeys.map(preset=>({preset,weight:0})))
    },'Blend','secondary fill'))
    if(current().length){
      const keep=button('应用混合',()=>ctx.edit(s=>commitBlend(s.head,ctx.pending.s.head),'commit',{panel:true}),'Check','primary fill')
      ctx.watch(()=>keep.disabled=!current().some(x=>x.weight>0))
      blend.append(keep)
      if(id==='global'){
        const both=pairedButton(ctx,current().map(d=>d.preset),'face',()=>current().map(d=>d.weight))
        if(both)blend.append(both)
      }
    }
    blend.append(info(donors.length?'拖动区域即可从其当前形状进行混合。按住 Shift 可混合整个头部。':'混合需要另一个面部预设。'))
    panel.append(blend)
    if(h.appliedBlends?.length){
      const rows=h.appliedBlends.map((step,i)=>{
        const regions=Object.keys(step.blend||{}).filter(k=>step.blend[k]?.some?.(x=>x.weight>0))
        const names=regions.map(k=>k==='global'?'整个头部':list.find(m=>m.id===k)?.label||labelFor(k))
        if(step.resetNeck)names.push('将颈部对齐到身体')
        if(step.pair&&ctx.s.layers.some(op=>op.pair===step.pair))names.splice(0,names.length,'头部与身体')
        if(hasLocal(step))names.push(Object.keys(step.strokes||{}).length?(Object.keys(step.regionEdits||{}).length?'雕刻与变换':'雕刻'):'变换')
        const remove=()=>{
          const linked=step.pair&&ctx.s.layers.findIndex(op=>op.pair===step.pair)
          if(Number.isInteger(linked)&&linked>=0)return ctx.changeLayers(list=>list.splice(linked,1))
          ctx.edit(s=>removeBlendStep(s.head,i),'commit',{panel:true})
        }
        return div('split',span('hint',(i+1)+' · '+(names.join(' · ')||'编辑')),
          tool('Trash2','移除面部编辑 '+(i+1),remove))
      })
      panel.append(section(ctx,'已应用编辑 · '+rows.length,rows,true))
    }
    panel.append(creatorHead(),manipulators())
    return panel
  }
  if(!selected)return panel
  const id=selected.id,limits=!sculpt&&(head.transformInfo(ctx.s.head,id)||selected.limits)
  const delta=(s=ctx.s)=>sculpt?readStroke(s.head,id):head.transformInfo(s.head,id)||s.head.transforms[id]
  const get=field=>(sculpt?delta():delta()?.[field])||[0,0,0]
  if(sculpt){
    const pinned=ctx.s.head.pins.includes(id)
    upper.append(div('split',pressed(button(pinned?'取消固定':'固定点',()=>ctx.toggleMarkerPin(id),pinned?'PinOff':'Pin','secondary small'),pinned),
      button('移除',()=>ctx.changeLandmark(selected.vertex,false),'Trash2','secondary small')))
  }else{
    upper.append(toggle('限制变换',ctx.s.head.bounds!==false,v=>set('bounds',v)))
  }
  for(const field of sculpt?['translation']:['translation','rotation']){
    const rot=field==='rotation'
    const controls=(rot?axes:dimensions).map((label,i)=>{
      const [min,max]=ctx.markerLimits(selected,field,i)
      const read=()=>get(field)[i]||0
      const write=(v,p)=>ctx.edit(s=>{
        const vec=[...get(field)];vec[i]=v
        ctx.setMarker(s,selected,field,vec)
      },p)
      return slider(ctx,{label:axisLabels[label]??label,min,max,step:.1,unit:rot?'°':'mm'},read,write,{readonly:max-min<.001,saved:s=>(sculpt?delta(s):delta(s)?.[field])?.[i]??0,continuous:true,places:2,ends:!sculpt&&max-min>.001})
    })
    panel.append(section(ctx,rot?'旋转':'位置',controls,true))
  }
  if(!sculpt){
    const bounded=ctx.s.head.bounds!==false
    panel.append(div('pad',slider(ctx,{label:'缩放',unit:'×',min:bounded?limits.minScale:.5,max:bounded?limits.maxScale:1.65,step:.01},()=>delta()?.scale??1,(v,p)=>ctx.edit(s=>ctx.setMarker(s,selected,'scale',v),p),{saved:s=>delta(s)?.scale??1})))
  }else{
    const pins=ctx.s.head.pins.length
    panel.append(section(ctx,pins?'加权固定点 · '+pins:'Creator 雕刻',[
      info(pins?'已固定的相邻点使用 Humanoit 求解器。取消固定所有点可恢复 Creator 雕刻。':'每次拖动都会编辑当前面部。求解器设置将应用于下一次拖动。'),
      component(ctx,{id:'regularization',label:'平滑',min:.00001,max:1,step:.00001,default:.03},shape,{places:5}),
      component(ctx,{id:'threshold',label:'PCA 阈值',min:.1,max:10,step:.1,default:3},shape),
      toggle('稳定相邻点',ctx.s.head.stabilize!==false,v=>set('stabilize',v)),
      ...(pins?[button('取消固定所有点',()=>set('pins',[]),'PinOff','secondary small')]:[])
    ],true))
  }
  panel.append(creatorHead(),manipulators(),div('pad',button('重置所选',()=>ctx.edit(s=>{
    const saved=ctx.origin.state.head
    const ids=s.head.symmetry?[id,selected.mirror]:[id]
    if(sculpt){
      resetStroke(s.head,selected)
      restoreKeys(s.head.edits,saved.edits,ids)
      for(const [key,stroke] of Object.entries(saved.strokes??{})){
        if(ids.includes(stroke.id)||ids.includes(stroke.mirror))(s.head.strokes??={})[key]=structuredClone(stroke)
      }
    }else for(const key of ['transforms','regionEdits']){
      if(s.head[key]||saved[key])restoreKeys(s.head[key]??={},saved[key],ids)
    }
  },'commit',{panel:true}),'RotateCcw','secondary fill')))
  return panel
}
