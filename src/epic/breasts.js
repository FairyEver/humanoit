import {settleBreasts} from './breast-physics.js'
import {clamp,smooth} from '../math/mesh.js'

export const breastControls=[
  ['size','大小',-30,45,'%','围绕现有中心增大或缩小，间距保持不变。'],
  ['projection','突出度',-12,20,'mm','将前表面向前或向后移动。'],
  ['width','宽度',-25,25,'%','围绕各中心加宽或收窄底部。'],
  ['roundness','圆润度',-100,100,'%','调整从锥形轮廓到圆润轮廓的过渡。'],
  ['upper','上部丰满度',-100,100,'%','塑造朝向锁骨的曲线。'],
  ['lower','下部丰满度',-100,100,'%','调整下缘褶皱上方的丰满度。'],
  ['lift','提升',-15,20,'mm','整体上移或下移。'],
  ['spacing','间距',-22,22,'mm','调整总跨度，每侧移动量为设定值的一半。'],
  ['gravity','重力',-100,100,'%','使丰满度下移并降低顶点。负值提供更多支撑。']
].map(([id,label,min,max,unit,tip])=>({id,label,min,max,unit,tip,step:unit==='mm'?.5:1}))

// These Params edits stay independent of the optional Sculpt stack.
export function activeDetail(s){
  if(s.custom!==false)return s.detail
  const {breasts,glutes,muscleDefinition,proportions,proportionVersion,localContours}=s.detail||{}
  return {...(breasts&&{breasts}),...(glutes&&{glutes}),
    ...(proportions&&{proportions}),...(proportionVersion&&{proportionVersion}),...(localContours&&{localContours}),...(muscleDefinition&&{muscleDefinition})}
}

export const physicsControls=[
  {id:'firmness',label:'紧实度',default:50,tip:'抵抗形变的能力。较软的组织拉伸更明显。'},
  {id:'damping',label:'阻尼',default:35,tip:'方向改变后运动平复的速度。'},
  {id:'support',label:'支撑',default:10,tip:'支撑层提供的额外约束。'}
]
export function physicsSettings(input){
  return Object.fromEntries(physicsControls.map(c=>[c.id,Number.isFinite(input?.[c.id])?clamp(input[c.id],0,100):c.default]))
}
export const breastSettings=input=>regionSettings(input,breastControls)
export function regionSettings(input,controls){
  const result={}
  for(const side of ['left','right']){
    for(const {id,min,max} of controls){
      const v=input?.[side]?.[id]
      if(Number.isFinite(v)&&v)(result[side]??={})[id]=clamp(v,min,max)
    }
  }
  if(input?.physics&&typeof input.physics==='object'){
    result.physics=physicsSettings(input.physics)
    if(input.physics.enabled===false)result.physics.enabled=false
  }
  else if(input?.physics===false&&Object.keys(result).length)result.physics=false
  return Object.keys(result).length?result:null
}

// Build the two patches once in the neutral mesh's material coordinates.
// The span endpoints are anatomical landmarks, not the front-most vertices.
// Use an oblique tangent across each cup and a longer fade above the apex.
// A smooth edge at the sternum keeps the opposite side completely stationary.
const cache=new WeakMap()
function patches(data){
  if(cache.has(data))return cache.get(data)
  const a=data.anchor
  const result=data.contours[2].vertex.map(v=>{
    const center=v*3,sign=Math.sign(a[center]),points=[]
    for(let i=0;i<a.length;i+=3){
      const x=sign*a[i],y=a[i+1]-a[center+1],z=a[i+2]
      if(x<=0||x>.19||y<-.07||y>.135||z<.052)continue
      const dx=x-sign*a[center],dz=z-a[center+2]
      const u=(.87*dx-.49*dz)/(dx<0?.117:.09)
      const h=y/(y<0?.067:.132)
      const r=Math.hypot(u,h)
      const edge=smooth(0,.043,x)*smooth(.052,.118,z)*smooth(1,.19,r)
      if(!edge)continue
      const upper=smooth(-.006,.059,y)
      const lower=smooth(.002,-.04,y)
      // Fill the shoulders of the vertical arc. A radial ring amplified
      // the off-centre silhouette and formed a ledge above the fold.
      const rim=smooth(0,.56,Math.abs(h))*(h<0?.36:1)
      const foldDistance=Math.hypot(dx,y+.06)
      points.push({i,edge,upper,lower,rim,u:u*1.32,h:h*(h<0?1:1.55),foldDistance})
    }
    return {side:sign>0?'left':'right',center,sign,points}
  })
  cache.set(data,result)
  return result
}

export function shapeBreasts(data,rest,input,bindings){
  const settings=breastSettings(input)
  if(!settings)return rest
  const physics=settings.physics&&settings.physics.enabled!==false
  const p=rest.positions.slice()
  for(const {side,center,sign,points} of patches(data)){
    if(!settings[side])continue
    const {size=0,projection=0,width=0,roundness=0,upper=0,lower=0,lift=0,spacing=0}=settings[side]
    const gravity=physics?0:settings[side].gravity||0
    const cx=p[center],cy=p[center+1]
    for(const pt of points){
      const {i,edge,rim}=pt
      const dx=p[i]-cx,dy=p[i+1]-cy
      // Radial dilation vanishes at the span endpoints in X and Y.
      // Only spacing translates the centers sideways. Gravity shears
      // the front down and transfers fullness from upper to lower pole.
      p[i]+=edge*(dx*(.007*size+.01*width)+sign*.0005*spacing)
      p[i+1]+=edge*(dy*.006*size+.001*lift-.00013*gravity*edge)
      // Ease combined reductions before a small shape caves into the ribs.
      // The projection control by itself stays linear throughout its range.
      const depth=.56*size+projection+.125*roundness*rim+
        .21*upper*pt.upper+.16*lower*pt.lower+.10*gravity*(pt.lower-pt.upper)
      p[i+2]+=.001*edge*(depth < -12 ? -12+7*Math.tanh((depth+12)/7) : depth)
    }
  }
  const breastCages=physics?settleBreasts(p,patches(data),settings,rest.positions,bindings):null
  return {...rest,positions:p,breastCages}
}
