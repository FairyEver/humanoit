// Percentages are stored per side alongside toe gestures. Unlike a pose,
// these describe how the foot responds and survive a change of keyframe.
const pads='Plantar response',spring='Toe springs',individual='Individual springs'
export const responseControls=[
  [pads,'padResponse','受压形变',0,100],
  [pads,'heelSoftness','脚跟柔软度'],
  [pads,'ballSoftness','前脚掌柔软度'],
  [pads,'tipSoftness','趾腹垫柔软度'],
  [pads,'padSpread','侧向膨出'],
  [pads,'padRecovery','恢复速度'],
  [pads,'soleFriction','地面摩擦'],
  [spring,'toeSpring','弹性响应',0,100],
  [spring,'restCurl','自然弯曲度',40,100],
  [spring,'springStiffness','刚度'],
  [spring,'springDamping','阻尼'],
  ...['bigtoe','indextoe','middletoe','ringtoe','littletoe'].map((name,i)=>
    [individual,name+'RestCurl',['大脚趾','第二脚趾','第三脚趾','第四脚趾','小脚趾'][i]])
].map(([group,id,label,value=100,max=200])=>({
  area:'Feet',kind:'response',group,id,label,default:value,min:0,max,unit:'%',step:1
}))
export const responseDefaults=Object.fromEntries(responseControls.map(c=>[c.id,c.default]))
export const padControls=responseControls.filter(c=>c.group===pads)
