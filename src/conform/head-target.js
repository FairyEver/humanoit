const n=24049
const headLabels=[
  '鼻尖','鼻梁','眉骨','左脸颊','右脸颊',
  '右眼外眼角','右上眼睑','右眼内眼角','右下眼睑','右上眼睑褶皱外段',
  '右上眼睑褶皱中段','右上眼睑褶皱内段','左眼内眼角','左上眼睑','左眼外眼角',
  '左下眼睑','左上眼睑褶皱外段','左上眼睑褶皱中段','左上眼睑褶皱内段','右鼻唇沟',
  '右嘴角','左嘴角','左鼻唇沟','右上唇','左上唇',
  '右下唇','左下唇','右鼻翼沟','右鼻孔','左鼻孔',
  '左鼻翼沟','下巴褶皱','下巴前侧','下巴下侧','下巴下方',
  '下喉部','右侧颈部','左侧颈部','右下颌','右下颌角',
  '右耳垂','右耳轮','右耳尖','右耳上部','右耳根',
  '右耳屏','右耳下部','左下颌','左下颌角','左耳垂',
  '左耳轮','左耳尖','左耳上部','左耳根','左耳屏',
  '左耳下部','枕骨','后颈','头顶'
]
export const pointLabel=p=>p.region==='head'?headLabels[+p.name.slice(1)-1]||p.label:p.label
// Approximate display only. The actual head fit starts from the key point
// registration or an explicitly pre-aligned input, never this box estimate.
export function approximateHead(b,scan,extent,aligned){
  if(aligned)return {positionsCm:b.base,scale:1,translationCm:new Float32Array(3)}
  const source=extent(b.base.subarray(0,n*3)),target=extent(scan)
  const scale=target.span[1]/source.span[1]
  const offset=Float32Array.from([0,1,2],i=>(target.lo[i]+target.hi[i]-scale*(source.lo[i]+source.hi[i]))*.5)
  return {positionsCm:b.base.map((v,i)=>v*scale+offset[i%3]),scale,translationCm:offset,estimate:true}
}
export function selectSection(indices,head){
  const out=[]
  const inside=head?i=>i<n:i=>i>=n
  for(let i=0;i<indices.length;i+=3)if(inside(indices[i])&&inside(indices[i+1])&&inside(indices[i+2]))
    out.push(indices[i],indices[i+1],indices[i+2])
  return new Uint32Array(out)
}
