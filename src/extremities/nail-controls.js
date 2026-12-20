// Plate geometry is opt-in so older projects keep their original nail beds.
export function addNailControls({shape,hands,fingers,feet,toes,labels,digitControls}){
  const start=digitControls.length
  shape(feet,'Nails','toePlates','凸起甲板',0,100,'%',100)
  // A zero amount inherits the project's nail polish. Store sRGB bytes
  // with the plate to avoid recoloring fingers or the opposite foot.
  shape(feet,'Nails','toePlateTint','局部甲油',0,100)
  for(const channel of ['Red','Green','Blue'])
    shape(feet,'Nails','toePlate'+channel,{Red:'红',Green:'绿',Blue:'蓝'}[channel],0,255,'sRGB',1)
  shape(feet,'Nails','toePlateGloss','清漆光泽',-50,50)
  shape(feet,'Nails','toePlateFold','甲缘与褶皱',-100,100)
  shape(feet,'Nails','toePlateContact','侧壁轮廓',0,100)
  shape(feet,'Nails','toePlateTranslucency','游离缘透光度',0,100)
  shape(feet,'Nails','toePlateIvory','游离缘暖度',0,100)
  shape(feet,'Nails','toePlateSatin','高光柔和度',0,100)
  for(const [i,id] of toes.entries()){
    const group=labels[i+5]
    shape(feet,group,id+'NailLateral','趾甲偏向小趾',-2,2,'mm',.1)
    shape(feet,group,id+'NailAxial','趾甲偏向趾尖',-2,2,'mm',.1)
    shape(feet,group,id+'NailPlateWidth','甲板宽度',-25,22)
    shape(feet,group,id+'NailPlateLength','甲板长度',-25,18)
    shape(feet,group,id+'NailInset','趾甲侧边距',0,.8,'mm',.05)
    shape(feet,group,id+'NailSeat','甲床深度',0,100)
    shape(feet,group,id+'NailEdge','游离缘',-.6,3,'mm',.1)
    shape(feet,group,id+'NailBand','浅色边缘宽度',-1,1.3,'mm',.05)
    shape(feet,group,id+'NailBandTilt','浅色边缘偏向小趾',-26,26,'°',.5)
    shape(feet,group,id+'NailArch','横向弧度',-60,80)
    shape(feet,group,id+'NailCurve','纵向弧度',-70,80)
    shape(feet,group,id+'NailThickness','甲板厚度',-.2,.5,'mm',.05)
    shape(feet,group,id+'NailCorners','边角圆润度',-50,70)
    shape(feet,group,id+'NailTilt','趾甲倾斜',-12,12,'°')
    shape(feet,group,id+'NailPolish','甲油浓度',-100,100)
  }
  for(const c of digitControls.slice(start))c.plate=true

  const first=digitControls.length
  const nail=(id,label,min,max,unit,step)=>shape(hands,'Nails',id,label,min,max,unit,step)
  nail('fingerPlates','凸起指甲',0,100,'%',100)
  nail('fingerPlateEdge','游离缘',0,15,'mm',.1)
  nail('fingerPlateTaper','指尖收窄',0,100)
  nail('fingerPlateArch','横向弧度',-60,80)
  nail('fingerPlateCurve','纵向弧度',-70,80)
  nail('fingerPlateThickness','甲板厚度',-.2,.6,'mm',.05)
  nail('fingerPlateFold','甲缘与褶皱',-100,100)
  nail('fingerPlateSheer','指尖透光度',0,100)
  nail('fingerPlateCool','游离缘冷度',-100,100)
  nail('fingerPlateTint','局部甲油',0,100)
  for(const channel of ['Red','Green','Blue'])
    nail('fingerPlate'+channel,{Red:'红',Green:'绿',Blue:'蓝'}[channel],0,255,'sRGB',1)
  nail('fingerPlateGloss','清漆光泽',-50,50)
  for(const [i,id] of fingers.entries()){
    shape(hands,labels[i],id+'NailRoot','甲缘延伸',-2,3.2,'mm',.1)
    shape(hands,labels[i],id+'NailShoulder','甲板宽度调整',-20,4)
    shape(hands,labels[i],id+'NailEdge','游离缘调整',-4,4,'mm',.1)
    shape(hands,labels[i],id+'NailTaper','指甲收窄调整',-50,50)
    shape(hands,labels[i],id+'NailTilt','左右倾斜',-12,12,'°',.5)
  }
  for(const c of digitControls.slice(first))c.fingerPlate=true
}
