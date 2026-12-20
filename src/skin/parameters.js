import {libraryItems} from '../../services/content-catalog.mjs'
// One schema for the live material, older projects and both inspector layouts.
const groups={
  'Library detail':[
    ['skinTileWidth','平铺宽度',110,'重复皮肤样本的宽度。',40,210,1,'mm'],
    ['skinTileBump','凹凸混合',65,'将库的凹凸与原始毛孔混合。'],
    ['skinTileRough','粗糙度细节',85,'来自灰度图的局部光泽变化。',0,200],
    ['skinTileColor','颜色细节',75,'围绕基础肤色的细微色彩变化。',0,200],
    ['skinTileTint','样本色调',15,'将样本的整体色调混入肤色。']
  ],
  'Body detail':[
    ['skinBodyTexture','身体贴图索引',2,'独立于体形选择身体法线和凹陷贴图组。',0,8,1,''],
    ['skinBodyDefinition','贴图强度',100,'调整 Studio 身体法线与凹陷阴影。设为 0 恢复程序化表面。网格保持不变。',0,200]
  ],
  'Body pigmentation':[
    ['skinPatchTone','色素斑块',0,'身体上不规则的明暗区域，独立于毛孔和雀斑。'],
    ['skinPatchFlush','不均匀泛红',0,'颈部以下的局部红润与苍白，独立于基础肤色。'],
    ['skinPatchSize','斑块大小',8,'静止皮肤中最宽泛色素变化的间距。',3,24,1,'mm'],
    ['skinPatchSeed','斑块图案',0,'选择可重复的排列，不改变体形。',0,99,1,'']
  ],
  'Pigment':[
    ['skinMelanin','黑色素',0,'通过表皮吸收提亮或加深基础肤色。',-100],
    ['skinPheo','褐黑色素',18,'将色素组合从棕黑向红黄偏移。'],
    ['skinEpidermis','表皮',80,'外层色素层的有效厚度。',35,160,1,'µm'],
    ['skinWarmth','暖度',0,'冷调至暖调底色。',-100],
    ['skinOlive','橄榄调',0,'粉调至橄榄调底色。',-100],
    ['skinSaturation','饱和度',100,'相对于所选肤色的色度。',0,160]
  ],
  'Blood & color variation':[
    ['skinBlood','血容量',35,'皮肤中的血红蛋白吸收。'],
    ['skinOxygen','氧合度',76,'混合脱氧与含氧血液光谱。'],
    ['skinFlush','脸颊与鼻部',32,'面部与耳部的局部泛红。'],
    ['skinJoint','关节泛红',35,'膝盖与脚踝处的暖色。'],
    ['skinEye','眼下',24,'眼下更冷、更暗的皮肤。'],
    ['skinMottle','斑驳',36,'宽泛不均匀的色彩与细微灌注。'],
    ['skinSun','日晒',0,'额头、颧骨和肩部周围的额外色素。']
  ],
  'Subsurface scattering':[
    ['skinScatter','散射',78,'将直接漫射光与依赖曲率的扩散混合。'],
    ['skinRadius','扩散缩放',1,'同时缩放全部六个扩散宽度。',0,5,.05,'×'],
    ['skinRed','红色扩散',100,'红色的相对扩散距离。',0,250],
    ['skinGreen','绿色扩散',100,'绿色的相对扩散距离。',0,250],
    ['skinBlue','蓝色扩散',100,'蓝色的相对扩散距离。',0,250],
    ['skinShadow','阴影扩散',42,'利用附近表面采样柔化主光阴影边缘。'],
    ['skinIndirectAO','分离遮蔽',0,'将烘焙遮蔽移至间接光。直接光遵循摆姿表面及其真实阴影。'],
    ['skinTransmission','背光',48,'穿透耳部和手指等薄区域的光。'],
    ['skinDepth','穿透深度',4,'红光的背光衰减长度。',.5,10,.1,'mm'],
    ['skinForward','前向散射',45,'使透射光向光源方向集中。']
  ],
  'Oil & highlights':[
    ['skinRoughness','粗糙度',52,'宽泛皮肤反射的宽度。'],
    ['skinIOR','折射率',1.42,'控制菲涅尔反射率的表面折射率。',1.25,1.65,.01,''],
    ['skinSpecular','高光强度',52,'两个表面反射的强度。'],
    ['skinOil','油性',28,'较窄油光反射的权重。'],
    ['skinGloss','油光光泽',45,'聚焦第二个高光。'],
    ['skinZone','T 区油光',42,'额头与鼻部的额外油光。'],
    ['skinCheekOil','脸颊光泽',0,'将颧骨高光与 T 区分离。',-100],
    ['skinOilBreak','油光变化',0,'用细碎油光斑块打散平滑反射。'],
    ['skinSweat','汗液',0,'成片积聚并锐化高光的湿气。'],
    ['skinFuzz','绒毛',22,'沿轮廓的柔和掠射光。']
  ],
  'Pores & fine lines':[
    ['skinTexture','毛孔深度',65,'单个毛孔与细颗粒的起伏。'],
    ['skinPoreScale','毛孔大小',100,'静止空间中毛孔图案的大小。',45,220],
    ['skinNormal','微观法线',65,'毛孔边缘与皮肤沟纹网络的细微坡度。'],
    ['skinGrain','细色颗粒',0,'为皮肤（包括脸颊和下巴）添加细密不均匀的色彩变化。'],
    ['skinCrevice','毛孔对比度',56,'烘焙毛孔凹陷处的局部阴影。'],
    ['skinPoreZone','中央毛孔起伏',0,'增强鼻部与内侧脸颊的毛孔起伏和阴影。'],
    ['skinLines','细纹',16,'眼周、额头和嘴部附近的细纹。'],
    ['skinDry','干燥度',14,'表面破碎的粗糙浅色斑块。'],
    ['skinCavity','凹陷深度',50,'自然褶皱与缝隙中的对比度。']
  ],
  'Photo detail':[
    ['skinMapDepth','照片雀斑',0,'从正面参考图提取的色素图案强度。',0,160],
    ['skinMapRed','照片色彩变化',0,'来自参考图的细微红金偏移，独立于明暗。',0,150],
    ['skinMapSheen','照片光泽',0,'让照片中的细小闪光在移动光源下改变局部油光和粗糙度。'],
    ['skinMapWarm','雀斑暖度',50,'将照片雀斑从赭褐偏移至铜色。'],
    ['skinMapCheek','脸颊覆盖',100,'上脸颊区域的照片细节。',0,160],
    ['skinMapNose','鼻部覆盖',100,'鼻梁与鼻尖区域的照片细节。',0,160],
    ['skinMapOuter','外部覆盖',100,'脸颊和鼻部以外区域的照片细节。',0,160]
  ],
  'Freckles & spots':[
    ['skinClusters','雀斑簇',0,'在鼻部和脸颊添加重叠的细密与宽大雀斑组。'],
    ['skinFreckles','雀斑密度',8,'面部细小色素簇的数量。'],
    ['skinFreckleSize','雀斑大小',100,'缩放雀斑图案。',40,240],
    ['skinFreckleDark','雀斑深度',52,'每个雀斑内褐色素的强度。'],
    ['skinBodySpots','身体雀斑',3,'将雀斑延伸至下颌以下。'],
    ['skinSpots','较大斑点',4,'浓缩色素的不规则斑块。']
  ]
}
export const skinGroups=Object.entries(groups).map(([name,list])=>({name,controls:list.map(
  ([id,label,initial,tip,min=0,max=100,step=1,unit='%'])=>({id,label,default:initial,tip,min,max,step,unit})
)}))
export const skinControls=skinGroups.flatMap(g=>g.controls)
export const skinDefaults=Object.fromEntries(skinControls.map(c=>[c.id,c.default]))
// Both relief choices use the same three files and share a GPU texture.
export const skinSamples=new Map(libraryItems.filter(item=>item.kind==='skin').flatMap(item=>[
  [item.id,{item,gray:false,label:item.title}],
  [item.id+'-gray',{item,gray:true,label:item.title+' · 灰度凹凸'}]
]))
export const skinLibrary={procedural:'程序化',...Object.fromEntries(
  Array.from(skinSamples,([id,{label}])=>[id,label]))}
export function libraryId(id){
  if(id===undefined)return 'procedural'
  if(typeof id!=='string'||!Object.hasOwn(skinLibrary,id))throw Error('未知的皮肤库项目。')
  return id
}
export const tones=['#f7d8c8','#f0c6ad','#e4b7a6','#e0ae90','#d9a481','#cb9074','#bd805e','#ac755d','#955f44','#814c3b','#714335','#60392e','#502e28','#402824','#332222','#26191a']
export const finishes={
  Natural:{},'Soft matte':{skinOil:7,skinZone:10,skinRoughness:69,skinSpecular:39,skinDry:27,skinFuzz:38},
  Dewy:{skinOil:64,skinGloss:55,skinDry:3,skinRoughness:42,skinZone:46,skinSweat:15},
  Oily:{skinOil:72,skinZone:90,skinGloss:68,skinRoughness:36,skinPoreScale:124,skinTexture:75},
  'After exercise':{skinSweat:80,skinOil:56,skinZone:65,skinBlood:61,skinFlush:80,skinMottle:47},
  Freckled:{skinFreckles:83,skinFreckleDark:77,skinBodySpots:49,skinFreckleSize:123,skinSpots:23,skinSun:29},
  Weathered:{skinDry:65,skinMottle:65,skinTexture:92,skinPoreScale:140,skinLines:82,skinSpots:64,skinSun:49,skinCavity:68,skinEye:56,skinRoughness:65}
}
export const views=['Shaded','Albedo','Roughness','Oil','Curvature','Thickness','Scattering','Specular','Normals','Micro relief','Detail fade']
export function readSkin(look){
  const result={}
  for(const c of skinControls){
    const v=look[c.id]
    result[c.id]=Number.isFinite(v)?Math.max(c.min,Math.min(c.max,v)):c.default
    if(c.id==='skinBodyTexture'||c.id==='skinPatchSeed')result[c.id]=Math.round(result[c.id])
  }
  return result
}
export function applyFinish(look,key){
  // Leave the individual's underlying complexion and optical profile alone.
  for(const g of skinGroups)if(!['Library detail','Body detail','Body pigmentation','Photo detail','Pigment','Subsurface scattering'].includes(g.name))
    for(const c of g.controls)look[c.id]=finishes[key]?.[c.id]??c.default
}
