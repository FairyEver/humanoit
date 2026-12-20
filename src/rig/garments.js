import {BufferAttribute} from 'three'
import {surfaceFamily,templates} from '../clothing/definitions.js'
import {createFitted} from '../clothing/fitted.js'

export function isFittedStocking(item){
  return templates[item.type]?.coverage==='fittedStockings'&&surfaceFamily(item)==='fitted'
}
export function visibleGarments(state){
  if(state?.look?.clothing===false)return []
  const items=state?.wardrobe?.items.filter(item=>item.visible!==false)??[]
  for(const slot of ['outer','bottom','head'])if(state?.look?.[slot]==='custom')
    items.push({id:'import:'+slot,type:'import',name:'导入的'+({outer:'外层',bottom:'下装',head:'头部'}[slot])})
  return items
}

// The final four-weight palette may differ from the original DNA. Read it
// after fitting and reduction, collapsing the body's UV seam copies by ID.
export function stockingBinder(body,surface,jointCount){
  const {skinIndex,skinWeight}=surface.attributes
  const row=new Int32Array(body.anchor.length/3).fill(-1)
  if(!skinIndex||!skinWeight||skinIndex.itemSize!==4||skinWeight.itemSize!==4||
    skinIndex.count!==body.baseIndex.length||skinWeight.count!==body.baseIndex.length)
    throw Error('中性长袜缺少最终身体权重。')
  for(let i=0;i<body.baseIndex.length;i++)row[body.baseIndex[i]]=4*i

  return (geometry,shell)=>{
    const {count,support,baseVertex}=shell
    if(!support||!count||baseVertex.length!==geometry.attributes.position.count)
      throw Error('长袜需要未细化的中性外壳。')
    const {primary,other,third,wB,wC,derived}=support
    const joints=new Uint16Array(baseVertex.length*4),weights=new Float32Array(joints.length)
    const totals=new Map()
    // Generated cuff intersections and edge midpoints can refer to earlier
    // intersections. Keep every joint until the final vertex is resolved.
    function accumulate(i,scale){
      const b=wB[i],c=wC[i]
      function add(id,factor){
        if(!Number.isFinite(factor)||factor < -1e-5)throw Error('长袜支撑权重无效。')
        if(factor<=0)return
        if(derived[i]){
          if(!(id<i))throw Error('生成的长袜顶点无效。')
          accumulate(id,scale*factor)
          return
        }
        const start=row[id]
        if(!(start>=0))throw Error('导出的身体中缺少长袜支撑。')
        let sum=0
        for(let j=start;j<start+4;j++){
          const joint=skinIndex.array[j],w=skinWeight.array[j]
          if(w===0)continue
          if(!(joint<jointCount)||!Number.isFinite(w)||w<0)throw Error('身体蒙皮影响无效。')
          totals.set(joint,(totals.get(joint)??0)+w*scale*factor)
          sum+=w
        }
        if(!sum)throw Error('长袜支撑没有身体权重。')
      }
      add(primary[i],1-b-c);add(other[i],b);add(third[i],c)
    }
    for(let i=0;i<count;i++){
      totals.clear()
      accumulate(i,1)
      const best=[...totals].sort((a,b)=>b[1]-a[1]||a[0]-b[0]).slice(0,4)
      const sum=best.reduce((s,entry)=>s+entry[1],0)
      if(!(sum>0))throw Error('缺少中性长袜影响。')
      for(let j=0;j<best.length;j++){
        joints[4*i+j]=best[j][0]
        weights[4*i+j]=best[j][1]/sum
      }
    }
    for(let i=count;i<baseVertex.length;i++){
      const src=4*baseVertex[i]
      if(src>=4*count)throw Error('长袜接缝支撑无效。')
      joints.copyWithin(4*i,src,src+4)
      weights.copyWithin(4*i,src,src+4)
    }
    geometry.setAttribute('skinIndex',new BufferAttribute(joints,4))
    geometry.setAttribute('skinWeight',new BufferAttribute(weights,4))
  }
}

// Build on the fitted identity only. Never copy a displayed pose, a pulled
// mesh, or a pressure refinement into the neutral inverse bind.
export function neutralStockings(body,frame,items,visit){
  const layers=[],neutral={...frame,refinement:null,seated:false,rightToe:false}
  for(const item of items.slice().reverse()){
    if(!isFittedStocking(item))continue
    const runtime=createFitted(body,item)
    try{
      runtime.update(neutral,item,0,'',layers)
      const shell=runtime.shell,mesh=runtime.group.children.find(obj=>obj.geometry===shell?.geometry)
      if(!mesh||!shell)throw Error('缺少合身长袜表面。')
      visit(item,mesh,shell,runtime.inactiveMarks?.length??0)
      const {left,right,top,bottom,thickness}=runtime.cloth
      layers.push({left,right,top,bottom,thickness})
    }catch(error){
      throw Error('无法绑定“'+item.name+'”。'+error.message+' 请检查贴合情况或在导出前隐藏该图层。',{cause:error})
    }finally{runtime.dispose()}
  }
}

// List the meshes that actually survived compaction and material baking.
// A requested supported layer may never silently disappear from the file.
export function garmentReport(items,owners,mode){
  const included=[],omitted=[],seen=new Set()
  for(const {id,name,type,inactiveMarks} of owners){
    if(seen.has(id))continue
    seen.add(id)
    included.push(inactiveMarks?{id,name,type,inactiveMarks}:{id,name,type})
  }
  for(const item of items){
    if(seen.has(item.id))continue
    if(item.type==='import')throw Error('缺少合身服装“'+item.name+'”。请重新打开 GLB 或在导出前隐藏该图层。')
    if(isFittedStocking(item))
      throw Error('缺少长袜“'+item.name+'”。请检查其剪裁与破损情况，或在导出前隐藏该服装。')
    const {id,name,type}=item
    omitted.push({id,name,type,reason:'没有可见网格'})
  }
  return {mode,included,omitted}
}
