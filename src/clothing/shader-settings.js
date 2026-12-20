// These are preview materials. Their controls have no effect on the mechanical
// fabric, its rest length, or its contacts.
const presets={
  hosiery:['透薄针织','#241f2b',.78,.64],
  silk:['真丝丝袜','#4d414a',.7,.53],
  woven:['平纹织物','#787687',1,.79],
  jersey:['平纹针织','#534962',1,.83],
  rib:['罗纹针织','#24202c',1,.69],
  satin:['缎面','#795165',1,.4],
  denim:['牛仔布','#344962',1,.87],
  velvet:['天鹅绒','#43223b',1,.94],
  leather:['皮革','#4b332b',1,.54],
  lace:['蕾丝','#342536',.93,.72],
  wool:['粗纺羊毛','#c5c6c7',1,.94],
  fineWoven:['细腻光泽织物','#167a7b',1,.66],
  brushedKnit:['磨毛针织','#947365',1,.91],
  washedTwill:['水洗斜纹','#466482',1,.79]
}
// Optical properties only. A pattern can keep its existing mechanical
// fabric, dye and maps while changing the structure of the exposed yarn.
const textiles={
  fineWoven:{pitch:.31,relief:.36,contrast:.13,variation:.18,sheen:.72,nap:.14},
  brushedKnit:{pitch:1.65,relief:.68,contrast:.26,variation:.26,sheen:.11,nap:.86},
  washedTwill:{pitch:.62,relief:.56,contrast:.31,variation:.53,sheen:.16,nap:.21}
}
export const isTextile=shader=>Object.hasOwn(textiles,shader)
export const shaderOptions=Object.entries(presets).map(([key,[label]])=>[key,label])
const num=(key,label,value,max=1,step=.001,min=0,unit='')=>({key,label,default:value,min,max,step,type:'number',unit})
const color=(key,label,value)=>({key,label,type:'color',default:value})
const bool=(key,label,value)=>({key,label,type:'boolean',default:value})
const tex=(key,label)=>({key,label,type:'texture',default:''})
const group=(name,...fields)=>({group:name,fields})
const fibers=group('纤维高光',
  num('specularStrength','纤维光泽',.55,2),
  color('primaryTint','主色调','#fff5ed'),
  num('primarySmoothness','主平滑度',.445),
  num('primaryShift','主偏移',.89,1,.001,-1),
  bool('secondaryLobe','副高光',true),
  color('secondaryTint','副色调','#c9d2ed'),
  num('secondarySmoothness','副平滑度',.967),
  num('secondaryShift','副偏移',-.135,1,.001,-1),
  bool('strandTangent','横向丝缕',true))
const rim=group('边缘光与透射',
  color('rimColor','边缘光色调','#b6b1bb'),
  num('rimPower','边缘光衰减',2,10,.01,.1),
  num('rimTransmission','边缘透射',.35,5),
  num('rimNoiseTiling','噪波重复次数',10,80,.1,.1),
  tex('rimNoise','边缘噪波'))
const pearl=group('珠光与闪点',
  num('pearlStrength','珠光强度',.387),
  num('pearlGrainScale','颗粒尺度',572,1800,1,1),
  num('pearlRandomness','随机度',.435),
  num('pearlSpecularStrength','高光强度',.64,2),
  num('pearlEdgeStrength','边缘强度',.128,2),
  num('pearlEdgeStart','边缘起始',0),
  num('pearlEdgeWidthPower','边缘衰减',.54,5,.01,.01),
  num('pearlPullEdgeWidth','拉伸边缘宽度',.0122,.08,.0001,.0001,'m'),
  num('pearlGlintStrength','闪点强度',.85,3),
  num('pearlGlintDensity','闪点密度',.117))
const coverage=group('哑光覆盖',
  num('frostBodyCoverage','躯干覆盖',.829),
  num('frostFootCoverage','足部覆盖',.889),
  num('frostClearAtStretch','拉伸透薄',1),
  num('frostMatteSmoothness','哑光平滑度',.837),
  num('frostBoundaryStrength','边界强度',1,2),
  num('frostBoundaryWidth','边界宽度',5.9,20,.1,.1,'px'),
  tex('footMask','足部遮罩'))
const thinning=num('thinningStretch','减薄拉伸',25,200,1,2,'%')
const knitCoverageControls=group(coverage.group,...coverage.fields.map(f=>f.key==='frostClearAtStretch'?thinning:f))
const detail=group('细节与自发光',
  num('detailTiling','细节重复次数',11,80,.1,.1),
  tex('detailNormal','细节法线'),
  num('detailNormalPower','法线强度',.2,2),
  tex('detailOcclusion','细节遮蔽'),
  num('detailOcclusionPower','遮蔽强度',1),
  bool('twoSided','双面',true),
  num('emissionTiling','自发光重复次数',4,80,.1,.1),
  color('emissionColor','自发光色调','#fff1dd'),
  num('emissionPower','自发光强度',1,5),
  tex('emissionMap','自发光'))
function sections(id){
  const [,tint,opacity,roughness]=presets[id]
  const textile=textiles[id]
  const knit=['hosiery','silk','jersey','rib'].includes(id)
  const gloss=['silk','satin','velvet'].includes(id)
  const body=group('表面',
    color('color','染色',tint),num('opacity','不透明度',opacity),
    num('roughness','粗糙度',roughness),num('metalness','金属度',0),
    num('rotation','布纹旋转',0,180,1,-180,'°'))
  const weave=group('织纹',
    num('normalStrength','法线强度',1,3),
    ...(textile?[num('yarnPitch',id==='brushedKnit'?'针距宽度':'纱线间距',textile.pitch,5,.01,.08,'mm')]:[]),
    num('weaveTiling',textile?'织纹贴图重复次数':'平铺次数',id==='rib'?4:12,80,.1,.1),
    num('weaveNormalStrength','织纹起伏',textile?.relief??.845,3),
    num('weaveContrast','织纹对比度',textile?.contrast??(id==='wool'?.88:knit?.025:.09)),
    tex('weaveNormalMap','织纹法线'))
  const strain=group('拉伸与褶皱',
    bool('tensionMode','跟随拉伸',true),
    num('wrinkleStrength','皱纹强度',9,25,.1),
    num('tensionNormalBoost','张力增强',1.5,5,.01),
    tex('baseWrinkleMap','静止皱纹法线'),tex('wrinkleMap','褶皱法线'))
  const maps=group('贴图',num('mapScale','每米重复次数',4,80,.1,.1),
    tex('colorMap','基础颜色'),tex('normalMap','表面法线'),
    tex('roughnessMap','粗糙度'),tex('opacityMap','不透明度'),tex('occlusionMap','环境遮蔽'))
  const result=[body,weave,strain]
  if(textile)result.splice(2,0,group('织物表面',
    num('dyeVariation',id==='washedTwill'?'水洗变化':'染色变化',textile.variation),
    num('specularStrength','纤维光泽',textile.sheen,2),
    num('fiberNap','表面绒毛',textile.nap)))
  if(id==='wool')result.push(
    group('羊毛纱线',
      num('woolRepeat','罗纹间距',64,180,1,10,'mm'),
      num('woolCourse','线圈高度',8,24,.1,1,'mm'),
      num('woolFuzz','纤维绒毛',.75,2),
      num('woolHeather','混色效果',.45,1)),
    group('纱线染色',
      bool('woolGradient','自下摆渐变',true),
      color('woolHemColor','底部染色','#606469'),
      num('woolFade','渐变长度',152,1000,1,1,'mm'),
      bool('woolStripe','对比条纹',false),
      color('woolStripeColor','条纹染色','#eae6e0'),
      num('woolStripeOffset','条纹中心',24,300,.5,0,'mm'),
      num('woolStripeWidth','条纹宽度',14,100,.5,1,'mm')))
  if(id==='woven')result.push(group('下摆饰边',
    bool('stripedHem','双条纹',false),color('stripeColor','线迹颜色','#e5e1d8'),
    num('stripeOffset','下摆偏移',5,80,.5,0,'mm'),num('stripeWidth','条纹宽度',8,40,.5,.5,'mm'),
    num('stripeGap','间距',4,40,.5,0,'mm')))
  if(id==='hosiery')result.push(coverage,pearl)
  if(id==='lace')result.push(group('镂空',num('laceScale','每米重复次数',45,160,.5,5),num('laceDensity','蕾丝密度',.5)))
  if(id==='silk')result.push(detail)
  if(gloss||id==='hosiery')result.push(fibers,rim)
  return [...result,maps]
}
const schema=new Map(shaderOptions.map(([id])=>[id,sections(id)]))
const fields=new Map(Array.from(schema,([id,groups])=>[id,groups.flatMap(g=>g.fields)]))
const defaults=new Map(Array.from(fields,([id,list])=>[id,{shader:id,...Object.fromEntries(list.map(f=>[f.key,f.default]))}]))
const knitControls=schema.get('hosiery').map(g=>g===coverage?knitCoverageControls:g)
const knitFields=[...fields.get('hosiery'),thinning]
// Store both parameters on upgraded materials for undo. Show only the
// control that corresponds to the selected response.
export function materialFields(shader,knitVersion){
  return shader==='hosiery'&&knitVersion===2?knitFields:fields.get(shader)
}
export function stockingFoldSlot(type,region,shader){
  return type==='stocking'&&region!=='band'&&(shader==='hosiery'||shader==='silk')
}

export function materialControls(shader,knitVersion){
  if(shader==='hosiery'&&knitVersion===2)return knitControls
  return schema.get(shader)||schema.get('woven')
}
export function shaderDefaults(shader){return {...(defaults.get(shader)||defaults.get('woven'))}}
function valid(field,value){
  switch(field.type){
    case 'color':return typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value)
    case 'number':return Number.isFinite(value)
    case 'boolean':return typeof value==='boolean'
    case 'texture':return typeof value==='string'&&(value===''||(value.length<=1500000&&/^data:image\/(?:png|webp|jpeg);base64,[a-zA-Z0-9+/]+={0,2}$/.test(value)))
  }
}
export function normalizeMaterial(input,fallback='woven'){
  const preset=typeof fallback==='string'?fallback:fallback?.shader
  const id=schema.has(input?.shader)?input.shader:schema.has(preset)?preset:'woven'
  const out=shaderDefaults(id)
  // The absence of a version identifies saved legacy materials, even when
  // a new garment supplies the appearance fallback for missing fields.
  if(input?.knitVersion!==undefined){
    const {knitVersion}=input
    if(knitVersion!==1&&knitVersion!==2)throw new RangeError('不支持的针织版本')
    if(id==='hosiery'){
      out.knitVersion=knitVersion
      if(knitVersion===2)out.thinningStretch=thinning.default
    }
  }
  for(const field of materialFields(id,out.knitVersion)){
    const {key,min,max}=field
    let value=input?.[key]
    if(!valid(field,value)){
      if(id!==preset||!valid(field,fallback?.[key]))continue
      value=fallback[key]
    }
    out[key]=field.type==='number'?Math.max(min,Math.min(max,value)):value
  }
  return out
}

// Relaxed yarn coverage before maps, opacity, damage and angle. Keep in
// sync with the fragment shader. The threshold in percent marks half the
// possible thinning on the leg. Reinforced foot yarn opens more slowly.
export function knitCoverage(coverage,foot,stretchPct,extension,compression,footCoverage=coverage){
  const ratio=.5*extension/(stretchPct*.01),t=Math.min(1,ratio)
  const shoulder=.12,u=Math.min(1,Math.min(t,1-t)/shoulder)
  const side=shoulder*u*u*u*(1-.5*u)/(1-shoulder)
  const clear=t<shoulder?side:t>1-shoulder?1-side:(t-.5*shoulder)/(1-shoulder)
  const x=Math.max(0,Math.min(1,(coverage-.45)/.31))
  const dense=x*x*(3-2*x)
  const leg=coverage*(1-clear*(1-dense)-.28*t*t*(3-2*t)*dense)
  const reinforced=footCoverage*2**(-.4*ratio)
  return Math.min(1,(leg*(1-foot)+reinforced*foot)*(1+.3*Math.min(1,compression/.22)))
}
