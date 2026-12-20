import {weld} from './pattern-weld.js'

export class TackError extends Error {}

export function validateTacks(pattern,contains){
  const {tacks}=pattern
  if(tacks===undefined)return
  if(!Array.isArray(tacks)||tacks.length>512)throw new TackError('最多可使用 512 个服装钉合点。')
  const panels=new Map(pattern.panels.map(p=>[p.id,p]))
  for(const tack of tacks){
    for(const point of [tack?.a,tack?.b]){
      const panel=panels.get(point?.panel)
      if(!panel||![point.x,point.y].every(x=>Number.isFinite(x)&&Math.abs(x)<=50000)||!contains(panel,point))
        throw new TackError('请将每个钉合端点放在其裁片的草稿坐标上。')
    }
    const {a,b,length=3,strength=1}=tack
    if(a.panel===b.panel&&a.x===b.x&&a.y===b.y)throw new TackError('请选择两个不同的钉合端点。')
    if(!Number.isFinite(length)||length<1||length>500||!Number.isFinite(strength)||strength<0||strength>1)
      throw new TackError('钉合长度需为 1–500 mm，强度需为 0–1。')
  }
}

export function copyTacks(tacks){
  const point=({panel,x,y})=>({panel,x,y})
  return tacks.map(({a,b,length=3,strength=1})=>({a:point(a),b:point(b),length,strength}))
}

// Keep attachments in the panel's drafting frame when moving or cutting it.
export function attachmentPoints({pins,tacks}){
  return tacks?.length?[...pins,...tacks.flatMap(({a,b})=>[a,b])]:pins
}

// Avoid sliver triangles at a boundary. A tack may share an edge sample,
// but must never split one side of a sewn edge independently.
export function edgeSample(points,boundary,p,spacing){
  let nearest=-1,best=(spacing*.1)**2
  for(let i=0,j=boundary-1;i<boundary;j=i++){
    const a=points[j],b=points[i],dx=b.x-a.x,dy=b.y-a.y
    const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1)))
    const d=(p.x-a.x-t*dx)**2+(p.y-a.y-t*dy)**2
    if(d<best){best=d;nearest=t<.5?j:i}
  }
  return nearest
}

// Map draft marks to render vertices separately from the avatar pin set.
// Verify after sewing too, as transitive seam welds may merge either end.
export function bindTacks(pattern,mesh,vertices){
  if(!pattern.tacks?.length)return
  const {map,groups}=weld(mesh),seen=new Set()
  if(pattern.tacks.filter(t=>t.strength!==0).length>3*groups.length)
    throw new TackError('此网格的钉合点过多。请增大间距或移除部分钉合点。')
  mesh.tacks=pattern.tacks.map(({a,b,length=3,strength=1})=>{
    const i=vertices.get(a),j=vertices.get(b),x=map[i],y=map[j]
    if(x==null||y==null||x===y)
      throw new TackError('网格化和缝合后钉合端点仍需保持分离。请将它们移开或增大间距。')
    const pair=Math.min(x,y)*65536+Math.max(x,y)
    if(seen.has(pair))throw new TackError('缝合后出现重复的钉合点。请将端点移开或增大间距。')
    seen.add(pair)
    return [i,j,length*.001,strength]
  })
}
