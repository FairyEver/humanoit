import {garmentUniforms} from '../clothing/shader.js'
import {capture} from './controls.js'
import {contributes} from './garment-capture.js'
import {CommandError} from './errors.js'
import {versionOf} from './outfit.js'

const legend='面板统计将每个显示顶点按面板计一次。应变采用相对排列后静止形状的最大有符号边长变化，并插值到显示网格。蓝色表示压缩，青色表示中性，黄色到红色表示拉伸。接触度估算无符号身体接近度，从蓝色（0，≥10 mm）到红色（1，≤5 mm）。nearFraction 统计 ≥0.5 的数值。此指标无法测量压力、穿插或图层间接触。'
const unavailable=()=>new CommandError('此图层没有实时贴合数据。请显示缝合服装并等待其网格加载。')

// Read the same interpolated attributes used by the fabric shader. The
// display mesh includes edge midpoints and crease copies. Counting index
// entries instead would give more weight to vertices with more neighbours.
function inspectPanels(mesh,item){
  const {geometry,material}=mesh
  const {index,groups,attributes:{position,strain,contact}}=geometry
  if(!index||!position||position.count!==strain?.count||position.count!==contact?.count||
    groups.length!==item.pattern.panels.length)throw unavailable()
  const visited=new Uint8Array(position.count)
  return groups.map(({start,count,materialIndex},panel)=>{
    const mat=material[materialIndex],id=item.pattern.panels[panel].id
    const mode=garmentUniforms(mat)?.g_diagnostic
    if(!mode||!mat.visible||mat.name!==id||!count)throw unavailable()
    let min=Infinity,max=-Infinity,sum=0,total=0,peak=0,near=0,vertices=0
    for(let k=start;k<start+count;k++){
      const i=index.getX(k)
      if(visited[i]===panel+1)continue
      visited[i]=panel+1
      const value=strain.getX(i)*100,proximity=contact.getX(i)
      if(!Number.isFinite(value)||!(proximity>=0&&proximity<=1))throw unavailable()
      min=Math.min(min,value);max=Math.max(max,value);sum+=value
      total+=proximity;peak=Math.max(peak,proximity)
      if(proximity>=.5)near++
      vertices++
    }
    const report={id,vertices,strainPercent:{min,mean:sum/vertices,max},
      contact:{mean:total/vertices,max:peak,nearFraction:near/vertices}}
    return {mat,mode,previous:mode.value,transparent:mat.transparent,depthWrite:mat.depthWrite,report}
  })
}

export function run(ctx,name,{id,version,map,...view},options){
  const {s,clothing,motion,stage}=ctx
  if(name!=='humanoit_garment_fit_map')throw new CommandError('未知的服装贴合命令。')
  if(versionOf(ctx)!==version)throw new CommandError('穿搭已更改。请重新读取 humanoit_list_outfit。')
  const item=s.wardrobe?.items.find(i=>i.id===id)
  if(s.engine!=='epic'||!item?.pattern||!item.visible||s.look.clothing===false)
    throw new CommandError('请从 humanoit_list_outfit 中选择可见的缝合纸样。')
  if(clothing.pattern||ctx.footLift?.active||motion?.active||motion?.dynamic||motion?.baking||motion?.loading||ctx.view.spin)
    throw new CommandError('请先暂停运动和转台，并退出 Pattern 或足部检查。')
  if(['clay','wire','rig'].includes(stage.pipeline?.id))throw new CommandError('拍摄贴合图前请选择完整着色。')
  const instance=clothing.instances().find(r=>r.item===item)?.instance
  const mesh=instance?.group.children[0]
  if(!instance?.group.visible||!mesh?.visible||!mesh.isMesh||!stage.model)throw unavailable()
  const panels=inspectPanels(mesh,item)
  const baked=!!item.drape&&!!clothing.baked(id,{currentPose:true})
  const fitStatus=clothing.restStatus(id)
  // Mirror the fabric diagnostic pass, including opaque coverage for lace
  // and sheer panels. Keep the workspace overlay, other layers, drape and
  // undo state untouched. Native capture restores the camera synchronously.
  try{
    for(const {mat,mode,transparent} of panels){
      mode.value=map==='strain'?1:2
      mat.transparent=false
      mat.depthWrite=true
      if(transparent)mat.needsUpdate=true
    }
    options.progress('正在拍摄服装贴合…')
    let visible=false
    const image=capture(ctx,view,frame=>{
      visible||=contributes(ctx,instance.group,frame)
    })
    if(!visible)throw new CommandError('服装被遮挡或不在当前视图中。请检查取景和图层。')
    return {...image,id,version,map,baked,fitStatus,legend,panels:panels.map(p=>p.report)}
  }finally{
    for(const {mat,mode,previous,transparent,depthWrite} of panels){
      mode.value=previous
      mat.transparent=transparent
      mat.depthWrite=depthWrite
      if(transparent)mat.needsUpdate=true
    }
    stage.render()
  }
}
