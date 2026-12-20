// Vertex IDs refer to the neutral SKM_Face. Paired features are listed on
// the character's left. The editor projects their real right-side partners.
export const groups={
  Eyes:[
    [3896,'外眼角',22],[4009,'内眼角',17],[4050,'上眼睑',16],[7636,'下眼睑',16],
    [7547,'内眼褶',11],[7518,'外眼褶',12],[4032,'内侧睫毛线',10],[3988,'上睫毛线',10],[3913,'外侧睫毛线',10],[3952,'内侧下睑缘',11],[3899,'外侧下睑缘',10]],
  Brows:[[5117,'眉头',22],[5120,'眉峰',26],[5118,'眉尾',23],[16044,'眉间',22],[2949,'额头',55],[2947,'额弧',56],[2943,'眉骨',34],[23051,'太阳穴',46]],
  Nose:[[2935,'鼻梁',25],[9819,'鼻根',18],[22588,'鼻侧壁',26],[17064,'鼻背',24],[17088,'鼻尖',22],[7171,'鼻孔缘',15],[11233,'鼻翼基底',19],[11424,'鼻翼',19],[17148,'鼻底',18]],
  Lips:[[6135,'嘴角',24],[12104,'唇峰',14],[6155,'唇峰顶',13],[6099,'上唇轮廓',15],[6405,'唇线',16],[12691,'闭唇线',17],[3121,'下唇轮廓',16],[12071,'下唇',18],[15046,'颏唇沟',34],[7260,'酒窝',24]],
  Contour:[[5111,'上颊',46],[9921,'颧宽',51],[3667,'笑纹',30],[5369,'下颊',47],[9318,'中颊',38],[10376,'颊部轮廓',38],[23185,'下颌缘',55],[23430,'下颌斜度',55],[10895,'下巴曲线',55],[2977,'下巴基底',56],[5339,'下颌角',63],[10985,'下颌线',51],[5542,'下巴侧面',39],[16958,'下巴尖',42],[2982,'下巴下方',38]],
  Ears:[[8143,'上耳轮',34],[8020,'下耳轮',24],[22111,'耳屏',17],[4384,'耳垂',22]]
}
export const curves={
  Eyes:[[4009,4032,3988,3913,3896,3899,7636,3952,4009],[7547,7518]],
  Brows:[[5117,5120,5118]],Nose:[[2935,17064,17088,17148],[9819,22588,11424,17148]],
  Lips:[[12104,6155,6099,6135,3121,12071],[12691,6405,6135]],
  Contour:[[9921,5111,5369,5339,23185,10985,23430,10895,2977]],Ears:[[8143,8020,4384]]
}
export const definition=new Map(Object.values(groups).flat().map(([id,label,r])=>[id,{label,r}]))
// Sample each side independently. A mirrored Add should also preserve
// asymmetry in an existing sculpt until the artist actually moves a point.
export function newPoints(head,layer,id,mirror){
  const other=head.mirrorVertex(id)
  const radius=definition.get(id)?.r??definition.get(other)?.r??22
  const ids=mirror&&id!==other?[id,other]:[id]
  const added={}
  for(const i of ids)if(!layer?.points?.[i])added[i]=[...head.precisionOffset(layer,i),radius]
  return added
}
export function locationName(head,id){
  const pair=head.mirrorVertex(id)
  const d=definition.get(id)??definition.get(pair)
  return d?d.label+(id===pair?'':definition.has(id)?' · 左':' · 右'):'表面点 '+id
}
