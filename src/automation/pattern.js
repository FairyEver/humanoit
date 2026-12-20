import {TackError} from '../clothing/pattern-tacks.js'
import {checkWardrobeSize} from '../clothing/wardrobe-size.js'
import {addGarment,createWardrobe,createGarment,editRegion,fabrics,setBaseCoverage,setFabric,syncRegions} from '../clothing/wardrobe.js'
import {meshPattern} from '../clothing/pattern-mesh.js'
import {edgeLength,normalizePattern,panelSpacing,seamIntervals} from '../clothing/pattern.js'
import {panelBounds} from '../clothing/draft-tools.js'
import {pleatGrid} from '../clothing/pattern-pleats.js'
import {CommandError} from './errors.js'

class MeshLimit extends CommandError {}
const limits=Object.freeze({lattice:24000,edges:6000,stitches:4000,pins:1024,work:24e6,vertices:16000})

// Count candidates before expanding any marks or triangulating. The lattice
// tests only its own boundaries and pins. Charge both sides for their shared
// seam samples, but count each pair once against the garment stitch budget.
export function patternBudget(p,seamSamples){
  const grid=p.pleats&&p.kind==='skirt'&&p.panels.every(panel=>panel.points.length===6)?pleatGrid(p):null
  const byId=new Map()
  const panels=p.panels.map(panel=>{
    const spacing=panelSpacing(p,panel)
    const {w,h}=panelBounds(panel)
    const lattice=grid?(grid.cols+1)*(2*grid.rows+1):
      (1+Math.ceil(w/spacing))*Math.ceil(h/(spacing*Math.sqrt(.75)))
    const edges=grid?2*grid.cols+4*grid.rows:
      panel.points.reduce((n,_,i)=>n+Math.ceil(edgeLength(panel,i)/spacing),0)
    const stats={id:panel.id,spacing,lattice,edges,stitches:0,pins:0,work:0}
    byId.set(panel.id,{panel,stats})
    return stats
  })
  for(const pin of p.pins)byId.get(pin.panel).stats.pins++
  // Interior tack endpoints use the same insertion search as point pins.
  for(const {a,b} of p.tacks??[]){
    byId.get(a.panel).stats.pins++
    byId.get(b.panel).stats.pins++
  }
  let stitches=0
  const gridSteps=s=>{
    const n=s.edge===0||s.edge===3?grid.cols:grid.rows
    return Math.abs(Math.round((s.end??1)*n)-Math.round((s.start??0)*n))
  }
  for(const seam of p.seams){
    const a=byId.get(seam.a.panel),b=byId.get(seam.b.panel)
    const n=1+(grid?Math.max(1,gridSteps(seam.a),gridSteps(seam.b)):seamIntervals(p,seam,a.panel,b.panel))
    seamSamples?.push(n)
    a.stats.stitches+=n
    b.stats.stitches+=n
    stitches+=n
  }
  const budget={panels,limits,lattice:0,edges:0,stitches,pins:0,work:0}
  if(grid)budget.sharedRows=2*grid.rows+1
  for(const info of panels){
    const {lattice,edges,pins,stitches}=info
    info.work=grid?lattice*(pins+1):(lattice+pins)*(edges+stitches+pins)
    budget.lattice+=lattice
    budget.edges+=edges
    budget.pins+=pins
    budget.work+=info.work
  }
  return budget
}

export function checkPattern(item,includeMesh=false){
  const p=item.pattern
  if(!p)return
  const seamSamples=includeMesh?[]:undefined
  const meshBudget=patternBudget(p,seamSamples)
  function dense(key,n){
    const panels=meshBudget.panels
    const largest=panels.reduce((a,b)=>a[key]>=b[key]?a:b)
    const help=key==='pins'?'请减少点固定点或钉扣端点。':key==='stitches'?'请减少缝合跨度或增大间距。':
      '请增大最大面板的间距或简化其轮廓。'
    throw new MeshLimit('图案过于密集。'+key+' '+n+' 超过 '+limits[key]+
      '。最大来源是面板 '+(panels.indexOf(largest)+1)+'，间距 '+largest.spacing+' mm。'+help)
  }
  for(const key of ['lattice','edges','stitches','pins','work'])
    if(meshBudget[key]>limits[key])dense(key,meshBudget[key])
  let mesh
  try{mesh=meshPattern(p,{item})}
  catch(error){
    if(error.message?.startsWith('Pattern too dense')||error.message?.startsWith('图案过于密集'))throw new MeshLimit(error.message)
    if(error instanceof TackError)throw new CommandError(error.message)
    throw new CommandError('无法生成图案网格。请检查接缝跨度、面板轮廓和间距。')
  }
  const vertices=mesh.positions.length/3,triangles=mesh.indices.length/3
  for(const info of meshBudget.panels)info.vertices=0
  for(const index of mesh.panelIds)meshBudget.panels[index].vertices++
  if(vertices>limits.vertices)dense('vertices',vertices)
  if(!triangles||!mesh.positions.every(Number.isFinite)||!mesh.rest.every(Number.isFinite))
    throw new CommandError('无效的图案表面。请检查面板排列和尺寸。')
  return {vertices,triangles,meshBudget,...(includeMesh?{mesh,seamSamples}:{})}
}

// Budget-aware refinement at drafting time. Rebuild the requested panels
// and their shared seam samples only. Probe the real triangulation because
// the lattice estimate alone cannot predict the vertex count of a curve.
// Never move the cut, coarsen a neighbor or change density during playback.
function refinePanels(staged,{panels,spacing,maxVertices=limits.vertices}){
  const p=staged.pattern,chosen=new Set(panels)
  const selected=p.panels.filter(panel=>chosen.has(panel.id))
  if(selected.length!==panels.length)throw new CommandError('请从当前图案中选择不同的面板 ID。')
  const initial=selected.map(panel=>panelSpacing(p,panel))
  if(initial.every(mm=>mm<=spacing))throw new CommandError('所选面板已达到请求的距离。')
  // Try the requested distance first, then a bounded search between the
  // current sampling and target. Seams, pins and pleat grids count too.
  function probe(step){
    const replacements=new Map()
    for(const [i,panel] of selected.entries()){
      if(initial[i]<=spacing)continue
      const distance=step===64?spacing:initial[i]-(initial[i]-spacing)*step/64
      replacements.set(panel,{...panel,spacing:distance})
    }
    const pattern={...p,panels:p.panels.map(panel=>replacements.get(panel)??panel)}
    try{
      const stats=checkPattern({...staged,pattern})
      if(stats.vertices<=maxVertices)return {pattern,stats}
    }catch(error){
      if(!(error instanceof MeshLimit))throw error
    }
  }
  let result=probe(64)
  if(!result){
    let low=0,high=64
    while(high-low>1){
      const step=(low+high)>>1,candidate=probe(step)
      if(candidate){low=step;result=candidate}
      else high=step
    }
    if(!result)throw new CommandError('没有细化方案能符合网格预算。请减小所选区域或提高 maxVertices。')
  }
  staged.pattern=result.pattern
  return result.stats
}

// Normalize and validate in isolation. Never publish part of a seam edit
// or share a material object between the staged and live garments.
function block(item,kind){
  if(item){
    if(!item.pattern)throw new CommandError('请选择缝合图案图层，而不是贴合服装。')
    if(kind&&kind!==item.type)throw new CommandError('更改纸样类型需要新建图层。')
    return item
  }
  if(!kind)throw new CommandError('请按 kind 选择缝纫纸样，或提供现有图层 id。')
  return createGarment(kind)
}

export function readPattern(item,args,version){
  if(item&&args.kind)throw new CommandError('请指定图层 id 或新纸样类型，不能同时指定。')
  const {pattern,name,regions,baseCoverage='none'}=block(item,args.kind)
  return {version,id:item?.id,name,pattern,baseCoverage,meshBudget:patternBudget(pattern),fabrics:Object.keys(fabrics),
    regions:Object.entries(regions).map(([region,r])=>({region,fabric:r.fabric,color:r.material.color}))}
}

function draft(pattern){
  if(pattern.kind!=='skirt'&&(pattern.pleats||pattern.block))
    throw new CommandError('刀褶需要裙片纸样。')
  if(pattern.pleats&&pattern.panels.some(panel=>panel.points.length!==6))
    throw new CommandError('褶裙面板请使用六个点，或移除褶裥。')
  try{
    return normalizePattern({pins:[],seams:[],...pattern},pattern.kind,true)
  }catch(error){
    // validatePattern only emits static diagnostics such as a crossing outline.
    throw new CommandError(error.message)
  }
}

export function preparePattern(wardrobe,item,args){
  const kind=args.kind??args.pattern?.kind
  if(kind&&args.pattern&&args.pattern.kind!==kind)throw new CommandError('图案与纸样类型必须一致。')
  if(item&&!args.refine&&!args.pattern&&!args.name&&!args.fabric&&!args.color&&!args.regions?.length&&!args.baseCoverage)
    throw new CommandError('请提供替换图案、名称、基础覆盖或面料更改。')
  const next=block(item,kind)
  const staged=item?{...next,regions:structuredClone(next.regions)}:next
  if(args.name)staged.name=args.name
  if(args.baseCoverage!==undefined)setBaseCoverage(staged,args.baseCoverage)
  if(args.pattern){
    staged.pattern=draft(args.pattern)
    syncRegions(staged)
    if(!Object.hasOwn(staged.regions,staged.region))staged.region='whole'
  }
  const apply=(region,{fabric,color})=>{
    if(fabric)setFabric(staged,region,fabric)
    if(color)editRegion(staged,region,'material','color',color)
  }
  apply('whole',args)
  const seen=new Set()
  for(const entry of args.regions??[]){
    const {region}=entry
    if(!Object.hasOwn(staged.regions,region)||seen.has(region)||!entry.fabric&&!entry.color)
      throw new CommandError('请为每个现有区域指定一个颜色或面料更改。')
    if(region==='whole'&&(args.fabric||args.color||seen.size))
      throw new CommandError('请将整件面料和颜色放在面板更改之前。')
    seen.add(region)
    apply(region,entry)
  }
  const refined=args.refine&&refinePanels(staged,args.refine)
  const proposal=wardrobe?{...wardrobe,items:[...wardrobe.items]}:createWardrobe()
  if(item)proposal.items[proposal.items.indexOf(item)]=staged
  else addGarment(proposal,staged.type,staged)
  try{checkWardrobeSize(proposal)}
  catch{throw new CommandError('请减少服装贴图或图层以符合衣橱预算。')}
  return {staged,proposal,...(refined??checkPattern(staged))}
}
