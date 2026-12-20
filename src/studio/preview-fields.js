// Shared by the viewport, renderer uniforms and project validation.
export const percent=(id,label,initial=50,max=100,min=0)=>({id,label,type:'number',min,max,step:1,unit:'%',default:initial})
export const color=(id,label,value)=>({id,label,type:'color',default:value})
export const toggle=(id,label,value)=>({id,label,type:'boolean',default:value})

export const realisticFields=[
  {...toggle('portrait','人像灯光',false),group:'灯光'},
  {id:'exposure',label:'曝光偏移',type:'number',min:-2,max:2,step:.05,default:0,unit:'EV'},
  percent('key','主光',100,200),percent('fill','辅光',100,200),
  percent('ambient','环境光',100,200),percent('edge','轮廓光与背光',100,200),
  {...percent('microrelief','微观起伏',100,200),group:'表面'},
  percent('reflections','皮肤反射',100,200),
  percent('nailWindow','指甲反光',0),
  percent('contactDetail','接触细节',0),toggle('matteFloor','深色哑光地面',false),
  {...percent('diffusion','皮肤漫射',0),group:'屏幕空间漫射'},
  {...toggle('deepDiffusion','第二漫射层',false),requires:'diffusion'}
]

const angle=(id,label,initial,min,max)=>({id,label,type:'number',min,max,step:1,unit:'°',default:initial})
export const animeFields=[
  angle('azimuth','光照方向',-14,-180,180),angle('elevation','光照高度',45,-30,90),
  percent('shadow','阴影强度'),percent('bands','阴影色带'),percent('softness','边缘柔化'),
  percent('warmth','阴影暖度'),{...percent('faceLight','面部阴影'),requiresAnimeFace:true},
  percent('relief','背面阴影'),
  percent('highlight','高光'),percent('ink','线条粗细'),percent('detailInk','内部线条'),
  percent('surfaceDetail','织物纹理',0)
]
