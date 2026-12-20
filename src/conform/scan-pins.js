// Resolve only the landmarks exposed by the current editor layout.
export function availablePins(points,variant,hasSeparateHead=false){
  if(variant==='head')return points.filter(p=>p.region==='head')
  if(variant==='body'&&!hasSeparateHead)return points.filter(p=>p.region!=='head')
  return points
}
export function readPins(value,available){
  if(typeof value==='string')value=JSON.parse(value)
  if(value?.unit!==undefined&&value.unit!=='cm')throw Error('请加载以厘米 (cm) 为单位的匹配点。')
  const rows=Array.isArray(value)?value:value?.keypoints
  if(!Array.isArray(rows)||rows.length>available.length)throw Error('请为此网格选择关键点 JSON 文件。')
  const seen=new Set()
  return rows.map(p=>{
    const point=available.find(k=>k.index===p?.index||(p?.index==null&&k.name===p?.name))
    if(!point||seen.has(point.index))throw Error('未知或重复的模板点。')
    const pos=p.position
    if(!Array.isArray(pos)||pos.length!==3||pos.some(v=>!Number.isFinite(v)||Math.abs(v)>1e5))
      throw Error('每个对应点需要三个以厘米为单位的坐标。')
    seen.add(point.index)
    return {index:point.index,position:pos.slice()}
  })
}
