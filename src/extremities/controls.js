import {addFootShapeControls} from './foot-shape-controls.js'
import {responseControls} from './foot-response.js'
import {addNailControls} from './nail-controls.js'
// Left and right DNA joints have mirrored local frames. The same signed
// local rotation therefore creates a visually mirrored gesture.
export const fingers=['thumb','index','middle','ring','pinky']
export const toes=['bigtoe','indextoe','middletoe','ringtoe','littletoe']
export const digitControls=[]
export const toeLabels=['Big toe','Second toe','Third toe','Fourth toe','Little toe']
const labels=['Thumb','Index','Middle','Ring','Little',...toeLabels]
const hands='Hands',feet='Feet'
function control(area,group,kind,id,label,min,max,unit='%',step=1){
  digitControls.push({id,label,area,group,min,max,step,unit,kind})
}
function shape(area,group,id,label,min,max,unit='%',step=1){
  control(area,group,'shape',id,label,min,max,unit,step)
}
function angle(area,group,id,label,min,max){
  control(area,group,'pose',id,label,min,max,'°',1)
}
function action(area,group,id,label,min=0,max=100){
  control(area,group,'pose',id,label,min,max)
}
action(hands,'Gesture','grip','握拳')
action(hands,'Gesture','pinch','精准捏取')
action(hands,'Gesture','fingerSpread','张开',-35,100)
action(hands,'Gesture','palmCup','掌心内凹')
action(hands,'Gesture','opposition','拇指对掌')
angle(hands,'Wrist','wristFlex','屈曲',-55,55)
angle(hands,'Wrist','wristDeviation','桡侧偏斜',-30,20)
angle(hands,'Wrist','wristTurn','旋转',-70,70)
action(hands,'Wrist','wristSupport','手腕支撑')
shape(hands,'Wrist','wristWidth','宽度',-15,20)
shape(hands,'Wrist','wristDepth','厚度',-15,20)
shape(hands,'Palm','palmWidth','宽度',-16,18)
shape(hands,'Palm','palmLength','长度',-14,16)
shape(hands,'Palm','palmDepth','厚度',-22,25)
shape(hands,'Palm','thenar','拇指垫',-3,5,'mm',.1)
shape(hands,'Palm','hypothenar','外侧垫',-3,5,'mm',.1)
shape(hands,'Palm','hypothenarWidth','手掌外侧宽度',-2,3,'mm',.1)
shape(hands,'Palm','knuckleHeight','指节',-2,3,'mm',.1)
shape(hands,'Palm','fingerSpacing','手指间距',-1.5,4,'mm',.1)
for(const [i,id] of fingers.entries()){
  const group=labels[i]
  if(i===0){
    angle(hands,group,'thumbBase','根部屈曲',-18,32)
    angle(hands,group,'thumbSpread','外展',-15,32)
    angle(hands,group,'thumbRoll','轴向旋转',-35,40)
    angle(hands,group,'thumbMcp','掌指关节屈曲',-20,46)
    angle(hands,group,'thumbIp','指间关节屈曲',-22,65)
    shape(hands,group,'thumbPlacement','根部偏移',-7,7,'mm',.1)
    shape(hands,group,'thumbReach','根部伸展',-7,7,'mm',.1)
    shape(hands,group,'thumbWebDepth','虎口深度',-2,4,'mm',.1)
  }else{
    angle(hands,group,id+'Base','掌骨',-5,i>2?15:6)
    angle(hands,group,id+'Mcp','掌指关节屈曲',-35,52)
    angle(hands,group,id+'Pip','近端指间关节屈曲',-23,78)
    angle(hands,group,id+'Dip','远端指间关节屈曲',-14,60)
    angle(hands,group,id+'Spread','桡侧偏斜',-12,12)
    angle(hands,group,id+'Roll','轴向旋转',-12,12)
  }
}
action(feet,'Action','toeCurl','脚趾蜷曲',-100,100)
action(feet,'Action','toeFan','脚趾张开',-58,100)
action(feet,'Sole','toeCompliance','接触柔软度')
action(feet,'Sole','toeSideFill','趾间软组织')
action(feet,'Action','toeGather','脚趾并拢')
action(feet,'Action','toeLift','抬起脚趾')
angle(feet,'Ankle','ankleFlex','背屈',-48,27)
angle(feet,'Ankle','ankleRoll','内翻',-20,32)
angle(feet,'Ankle','ankleTurn','外旋',-24,32)
angle(feet,'Sole','ballFlex','前脚掌伸展',-22,55)
angle(feet,'Sole','ballRoll','前脚掌滚动',-10,10)
angle(feet,'Sole','ballTurn','前脚掌转动',-9,8)
angle(feet,'Sole','archFlex','纵弓',-8,12)
angle(feet,'Sole','metatarsalFan','跖骨扇展',-2,7)
action(feet,'Sole','padCompression','足垫受力')
action(feet,'Sole','plantarFolds','屈曲褶皱')
addFootShapeControls(shape)
shape(feet,'Ankle','ankleWidth','宽度',-15,18)
shape(feet,'Ankle','ankleOffset','脚踝侧向偏移',-5,5,'mm',.1)
shape(feet,'Ankle','ankleDepth','厚度',-15,18)
shape(feet,'Ankle','ankleBone','踝骨',-2,2.5,'mm',.1)
shape(feet,'Sole','footResidual','Footsie 表面贴合',0,100)
shape(feet,'Sole','forefootWidth','前脚掌宽度',-14,16)
shape(feet,'Sole','forefootTaper','前掌收窄',-15,14)
shape(feet,'Sole','innerBall','前掌内侧饱满度',-4,5,'mm',.1)
shape(feet,'Sole','outerBall','前掌外侧饱满度',-4,5,'mm',.1)
shape(feet,'Sole','instepFullness','足背饱满度',-5,7,'mm',.1)
shape(feet,'Sole','ballDepth','前脚掌厚度',-16,20)
shape(feet,'Sole','heelWidth','脚跟宽度',-18,20)
shape(feet,'Sole','heelDepth','脚跟突出',-5,7,'mm',.1)
shape(feet,'Sole','archHeight','足弓高度',-5,11,'mm',.1)
shape(feet,'Sole','archWidth','中足宽度',-14,16)
shape(feet,'Sole','archBend','中足侧向偏移',-5,5,'mm',.1)
shape(feet,'Sole','toeWebDepth','趾蹼深度',-4,7,'mm',.1)
shape(feet,'Sole','toePacking','脚趾紧拢',0,100)
shape(feet,'Sole','toeJointFullness','趾关节饱满度',-1,2.5,'mm',.1)
shape(feet,'Sole','toeSpacing','脚趾间距',0,2.8,'mm',.1)
for(const [i,id] of toes.entries()){
  const group=labels[i+5]
  angle(feet,group,id+'Mtp','跖趾关节伸展',-19,54)
  angle(feet,group,id+'Ip',i?'近端趾间关节屈曲':'趾间关节屈曲',-20,id==='littletoe'?37:42)
  if(i)angle(feet,group,id+'Dip','远端趾间关节屈曲',-12,i===4?26:34)
  angle(feet,group,id+'Spread','向外偏斜',-7,9)
  angle(feet,group,id+'Roll','轴向旋转',-12,12)
}
for(const [i,id] of [...fingers,...toes].entries()){
  const group=labels[i],area=i<5?hands:feet
  shape(area,group,id+'Length','长度',-22,24)
  if(area===hands){
    if(i){
      shape(hands,group,id+'PipPosition','近端指间关节位置',-5,5,'mm',.1)
      shape(hands,group,id+'DipPosition','远端指间关节位置',-5,5,'mm',.1)
    }else shape(hands,group,'thumbIpPosition','指间关节位置',-5,5,'mm',.1)
  }else{
    shape(feet,group,id+'Heading','自然角度',i===5?-8:-5,i===5?10:5,'°',.1)
    shape(feet,group,id+'TipHeading','趾尖角度',-18,18,'°',.1)
    if(i===5){
      shape(feet,group,'bigtoeProminence','内侧突出',-1.5,4,'mm',.1)
      shape(feet,group,'bigtoeRestRoll','自然旋转',-10,10,'°',.1)
    }
  }
  shape(area,group,id+'Width','宽度',-20,20)
  if(area===hands){
    shape(hands,group,id+'ShaftWidth','指干宽度',-20,16)
    shape(hands,group,id+'JointWidth',i?'近端指间关节宽度':'指间关节宽度',-16,18)
    if(i){
      shape(hands,group,id+'DistalJointWidth','远端指间关节宽度',-16,18)
      shape(hands,group,id+'JointBias','关节偏向小指',-10,10)
      shape(hands,group,id+'PipDefinition','近端指间关节轮廓',0,100)
    }
  }else{
    shape(feet,group,id+'ShaftWidth','趾干宽度',-18,24)
    shape(feet,group,id+'JointWidth','关节宽度',-18,24)
    shape(feet,group,id+'JointHeight','关节隆起高度',-1.5,2.5,'mm',.1)
    shape(feet,group,id+'JointShift','隆起偏向小趾',-2.5,2.5,'mm',.1)
    shape(feet,group,id+'JointTilt','内侧肩部抬升',-3.5,3.5,'mm',.1)
    shape(feet,group,id+'PulpWidth','趾尖饱满度',-20,32)
    shape(feet,group,id+'PulpBias','趾尖偏向小趾',-20,20)
  }
  shape(area,group,id+'Depth','厚度',-18,22)
  shape(area,group,id+'Taper','末端收窄',-18,24)
  shape(area,group,id+'Offset','侧向偏移',i<5?-3:-1.5,i<5?3:1.5,'mm',.1)
  shape(area,group,id+'Pad',i<5?'指腹垫':'趾腹垫',-1.5,2,'mm',.1)
  shape(area,group,id+'NailLength','甲床长度',-20,20)
  shape(area,group,id+'NailWidth','甲床宽度',-20,20)
}
export const digitPresets={
  open:{area:hands,label:'张开',values:{
    indexMcp:-12,indexPip:-10,indexDip:-3,middleMcp:-15,middlePip:-19,middleDip:-4,
    ringMcp:-17,ringPip:-22,ringDip:-5,pinkyMcp:-13,pinkyPip:-18,pinkyDip:-4,fingerSpread:34,thumbBase:-4
  }},
  fist:{area:hands,label:'握拳',values:{grip:100,opposition:90,palmCup:30}},
  pinch:{area:hands,label:'捏取',values:{pinch:100}},
  point:{area:hands,label:'指向',values:{middleMcp:40,middlePip:50,middleDip:34,ringMcp:39,ringPip:48,ringDip:34,pinkyMcp:38,pinkyPip:48,pinkyDip:36,fingerSpread:36,indexMcp:-10,indexPip:-9,opposition:37,palmCup:38}},
  hold:{area:hands,label:'握持',values:{grip:58,opposition:52,palmCup:34}},
  fan:{area:hands,label:'扇形张开',values:{fingerSpread:90,thumbSpread:13}},
  splayed:{area:feet,label:'张开',values:{toeFan:86}},
  toesUp:{area:feet,label:'抬趾',values:{toeLift:72}},
  curled:{area:feet,label:'蜷曲',values:{toeCurl:70}},
  tiptoe:{area:feet,label:'踮脚',values:{ankleFlex:-29,ballFlex:26,toeLift:12}},
  pointed:{area:feet,label:'绷脚',values:{ankleFlex:-35,ballFlex:-6,toeCurl:14}},
  ballet:{area:feet,label:'外旋',values:{ankleTurn:21,ankleFlex:-6,ballFlex:8}}
}
addNailControls({shape,angle,hands,fingers,feet,toes,labels,action,digitControls})
digitControls.push(...responseControls)
const keys=Object.fromEntries(digitControls.map(c=>[c.id,c]))
export function controlsFor(settings,side,kind){
  const values=Object.create(null)
  const local=settings?.[side]
  let active=false
  for(const id in keys){
    const c=keys[id]
    if((c.fingerPlate?'fingerPlates':c.plate?'plates':c.kind)!==kind)continue
    const raw=local?.[id]??settings?.[id]
    const v=Number.isFinite(raw)?Math.min(c.max,Math.max(c.min,raw)):0
    values[id]=v
    active||=v!==0
  }
  return active?values:null
}
