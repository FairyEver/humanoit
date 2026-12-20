import {cameraSummary,exampleMarkers,saveViews,loadViews,markKey,viewMarks,viewCount,cameraTypes,
  viewPoints,indexedMarks,placeMark,targetPixel,moveViews,curveLabel} from '../conform/viewpoints.js'
import {line,numeric,fold,pointFields,viewFields} from './custom-fields.js'
import {h,span,button,div,tool,info,icon,choose,select,toggle,fmt,readFile,download,slug} from './ui.js'

export const cameraDefaults=()=>({space:'3d',viewports:[],cameraIndex:-1,cameraPoint:'face',cameraMark:0,cameraWeight:1,cameraCurve:null})
export const lockedView=s=>s.points&&s.space==='2d'&&s.viewports[s.cameraIndex]||null
export const viewOptions=s=>{
  const c=cameraSummary(s.viewports)
  if(!c.all)return {}
  return {viewports:s.viewports.map(v=>v.curves?{...v,curves:v.curves.filter(c=>c.confidence>0)}:v),...(c.joints||c.surfaces?{cameraSettings:{joint2D:s.cameraWeight}}:{})}
}
export function cameraEditor(ctx,b,s,preview,{redraw,changed,say,onlyHead,alignPreview,needsPoints}){
  let undo=[]
  const counts=()=>cameraSummary(s.viewports)
  function reset(){
    Object.assign(s,cameraDefaults())
    undo=[]
  }
  function rebase(from,to){
    s.viewports=moveViews(s.viewports,from,to);undo=[]
  }
  const isFace=()=>s.target.variant!=='body'||!!s.target.head
  const points=()=>viewPoints(b,s.cameraPoint,s.target.variant,isFace())
  const active=()=>s.viewports[s.cameraIndex]
  function mutate(fn,hasChange=true){
    undo.push(structuredClone({viewports:s.viewports,cameraIndex:s.cameraIndex,cameraPoint:s.cameraPoint,cameraMark:s.cameraMark,cameraCurve:s.cameraCurve}))
    if(undo.length>32)undo.shift()
    fn()
    if(hasChange)changed()
    redraw()
  }
  function set(type,index){
    s.cameraPoint=type;s.cameraMark=index;s.cameraCurve=null;redraw()
  }
  function put(type,index,xy,opts){
    const v=active()
    if(!v||s.busy||s.space!=='2d')return
    mutate(()=>{s.cameraPoint=type;s.cameraMark=index;placeMark(v,type,index,xy,opts)})
    if(!s.fit&&xy)say('点已保存。'+(needsPoints()?'在面部至少标记三个不同特征。':'拖动蓝点以微调位置。'))
  }
  function capture(){
    const snap=preview.capture()
    if(!snap)return
    mutate(()=>{s.cameraCurve=null;s.cameraIndex=s.viewports.push(snap)-1;s.mode='scan'},false)
    say('相机已锁定。请在扫描模型上点击对应点。')
  }
  function sample(){
    const v=active()
    const marks=exampleMarkers(v,s.target,s.file.known)
    mutate(()=>{for(const m of marks)placeMark(v,'face',m.index,m.position)
      s.cameraPoint='face';s.cameraMark=marks[0]?.index??0})
    say('已将 '+marks.length+' 个已知示例点投影到此视图。')
  }
  function chooseView(i){s.cameraIndex=i;s.cameraCurve=null;redraw()}
  function curve(index,replacement){
    if(s.busy||!active()?.curves?.[index])return
    s.cameraCurve=index
    if(replacement)mutate(()=>{active().curves[index]=replacement})
    else redraw()
  }
  function contourPanel(v){
    const curves=v.curves,c=curves[s.cameraCurve]
    const pick=select('当前轮廓',[['','选择轮廓…'],...curves.map((q,i)=>[i,(q.confidence?'':'关闭 · ')+curveLabel(q.name)])],s.cameraCurve??'',id=>{
      s.cameraCurve=id===''?null:+id;redraw()
    },'slim')
    return div('scan-stack',line('轮廓 · '+curves.length,pick),
      fold('轮廓设置',
        onlyHead()&&toggle('使用曲线进行对齐',v.alignCurves!==false,val=>mutate(()=>{v.alignCurves=val})),
        line('重采样系数',numeric('重采样系数',v.curveResampling??5,val=>mutate(()=>{v.curveResampling=val}),{min:1,max:10,step:1,integer:true})),
        button('移除轮廓',()=>mutate(()=>{delete v.curves;s.cameraCurve=null}),'Trash2','link')),
      c&&div('scan-card',line('影响度',numeric('轮廓影响度',c.confidence,v=>curve(s.cameraCurve,{...c,confidence:v}),{max:1})),
        info('拖动轮廓点可重塑线条。按住 Shift 可只移动单个点。将影响度设为零可忽略此轮廓。')))
  }
  function keyFields(){
    const v=active(),type=s.cameraPoint,list=points()
    const i=list.findIndex(p=>p.index===s.cameraMark),p=list[i]
    const marked=indexedMarks(v),mark=marked.get(markKey(type,p.index))
    const pos=mark?targetPixel(v,mark):null
    const pick=select('相机特征点',list.map(k=>[k.index,(marked.has(markKey(type,k.index))?'✓ ':'')+k.label]),p.index,n=>set(type,+n),'slim')
    const step=k=>set(type,list[(i+k+list.length)%list.length].index)
    const labels=Object.entries(cameraTypes).filter(([key])=>key!=='face'||isFace())
    const coord=pos&&div('scan-view-readings',['X','Y'].map((label,k)=>h('label','scan-axis',span('',label),
      numeric(label+' 目标像素坐标',+pos[k].toFixed(3),val=>{const next=pos.slice();next[k]=val;put(type,p.index,next)},{max:k?v.height:v.width}))))
    const categories={};const jumps=viewMarks(v).map(m=>[markKey(m.position?'face':m.isJoint?'joint':'surface',m.index),m])
    const jump=select('已标记点',[['','跳转到点…'],...jumps.map(([key,m])=>{
      const family=key.split('/')[0]
      return [key,cameraTypes[family]+' · '+(categories[family]??=viewPoints(b,family,s.target.variant,isFace())).find(k=>k.index===m.index)?.label]
    })],'',id=>{const [t,j]=id.split('/');if(j)set(t,+j)},'slim')
    return [!onlyHead()&&choose('相机目标类型',labels,type,id=>set(id,0)),
      div('scan-stepper',tool('ChevronLeft','上一个相机特征点',()=>step(-1)),pick,tool('ChevronRight','下一个相机特征点',()=>step(1))),
      pos?div('scan-card',line('目标 · px',button('移除点',()=>put(type,p.index,null),'PinOff','link')),coord,
        type==='face'?line('置信度',numeric('置信度',Number(mark.confidence.toFixed(4)),v=>put(type,p.index,pos,{confidence:v}),{max:1})):
        line('点权重',numeric('点权重',mark.weight,v=>put(type,p.index,pos,{weight:v}),{max:1e4})))
        :info('点击扫描模型以匹配白色圆环。拖动蓝点可移动它。'),
      jumps.length>0&&line('已放置 · '+jumps.length,jump),
      type==='joint'&&info('目标使用关节中心。请将标记放在轮廓内。'),
      s.file.known&&onlyHead()&&button('投影示例点',sample,'ScanFace','link')]
  }
  async function load(){
    const file=await readFile('.json')
    if(!file)return
    try{
      if(file.size>2e6)throw Error('请选择相机视图 JSON 文件。')
      const data=loadViews(await file.text(),s.target)
      mutate(()=>{s.viewports=data;s.cameraIndex=0})
      say('已加载 '+data.length+' 个标定视图。')
    }catch(e){say(e.message,true)}
  }
  function controls(){
    const view=active(),stats=counts(),total=s.viewports.length
    if(!isFace()&&s.cameraPoint==='face')s.cameraPoint='surface'
    if(onlyHead())s.cameraPoint='face'
    if(!points().find(p=>p.index===s.cameraMark))s.cameraMark=points()[0].index
    const cameras=select('已捕获视图',[[-1,'自由环绕'],...s.viewports.map((v,i)=>[i,'视图 '+(i+1)+'  ·  '+viewCount(v)+' 个点'])],s.cameraIndex,v=>chooseView(+v),'slim')
    const record=button('锁定此视图',capture,'Camera','secondary')
    record.disabled=total>=32
    const back=button('撤销标记编辑',()=>{if(undo.length){Object.assign(s,undo.pop());changed();redraw()}},'Undo2','link')
    const save=button('保存视图',()=>download(JSON.stringify(saveViews(s)),slug(ctx.s.name)+'-views.json','application/json'),'Download','link')
    back.disabled=!undo.length;save.disabled=!total
    const align=button('预览对齐',alignPreview,'ScanFace','secondary')
    align.disabled=needsPoints()
    return [
      div('scan-stack scan-view-data',
        total>0&&div('scan-stepper',cameras,view&&tool('Trash2','删除此视图',()=>mutate(()=>{s.viewports.splice(s.cameraIndex,1);s.cameraIndex=-1},!!viewCount(view)))),
        view?div('scan-even',div('scan-lock-summary',icon('LockKeyhole'),view.width+' × '+view.height),button('自由环绕',()=>chooseView(-1),'Orbit','link')):record,
        !view&&info('环绕、平移或缩放，然后锁定视图。每个视图会保留各自的点。对于面部，请正面取景并确保双眼可见。'),
        !onlyHead()&&isFace()&&!view&&button('聚焦面部',()=>preview.focusIndex(2925,6),'Focus','link')),
      !!view?.curves?.length&&isFace()&&contourPanel(view),
      ...(view?keyFields():[]),
      onlyHead()&&!s.align.aligned&&align,
      onlyHead()&&needsPoints()&&info('请使用扫描模型上至少三个不同特征，例如两侧外眼角和一侧嘴角。'),
      div('scan-even',back,span('scan-meta',total+' 个视图 · '+stats.all+' 个生效')),
      div('scan-even',button('加载视图',load,'Upload','link'),save),
      view&&pointFields(s,preview.invalidate),viewFields(s,preview.invalidate)]
  }
  function pane(pairs){
    const switcher=choose('点位放置',[['3d','3D 点对'],['2d','相机视图']],s.space,id=>{
      if(s.space===id)return
      s.space=id;redraw()
    })
    return [switcher,...(s.space==='2d'?controls():pairs())]
  }
  function solver(){
    const c=counts()
    if(!c.all)return null
    const body=c.joints+c.surfaces
    return div('scan-card',line('相机视图',span('scan-meta',s.viewports.length+' · '+c.all+' 个目标')),
      c.curves>0&&line('生效轮廓',span('scan-meta',String(c.curves))),
      c.faces>0&&line('面部特征点',span('scan-meta',String(c.faces))),
      !!body&&line('身体 2D 权重',numeric('身体 2D 权重',s.cameraWeight,v=>{s.cameraWeight=v;changed()},{max:10000})),
      !!body&&choose('身体目标强度',[[0,'关闭'],[1,'轻微'],[100,'中等'],[1000,'较强']],s.cameraWeight,id=>{s.cameraWeight=id;changed();redraw()}),
      !!body&&info('Creator 初始为零。在此放置身体点会启用轻微权重。权重过高可能使身体偏离扫描模型。'))
  }
  return {pane,set,put,curve,reset,rebase,solver,capture,sample}
}
export function cameraReport(d){
  const v=d.camera
  if(!v)return null
  const row=(name,k,digits,unit)=>v.initial[k]==null?null:line(name,span('scan-measure',fmt(v.initial[k],digits)+' → '+fmt(v.reconstructed[k],digits)+unit))
  return div('scan-stack',h('h3','','相机目标'),div('scan-stats',
    v.rayHits>0&&line('射线命中',span('scan-measure',String(v.rayHits))),
    row('点位 RMS','rmsPixels',2,' px'),row('曲线 RMS','curveRmsPixels',2,' px'),row('身体 RMS','rmsNdc',5,' NDC')))
}
