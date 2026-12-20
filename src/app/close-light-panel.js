import {nixiePicker} from './nixie/picker.jsx'
import {button,component,div,info,section,toggle} from './ui.js'
import {defaultRimElevation,moods} from '../studio/rig-light.js'
import {keyDiameterLimit} from '../studio/close-light.js'
import {keyFlagControls} from '../studio/key-flag.js'

const source=s=>s.look
const hex=n=>'#'+n.toString(16).padStart(6,'0')

export function closeLightPanel(ctx){
  const look=ctx.s.look,spot=look.keySpot===true||look.fillSpot===true
  const rim=look.rimIndependent===true
  const strip=look.polishStrip===true
  // Keep a half-degree setting legible when switching back to broad lamps.
  const reflectionStep=value=>strip||Number.isFinite(value)&&!Number.isInteger(value) ? .5 : 1
  const target=()=>ctx.stage.orbit.target.toArray()
  const control=(id,label,min,max,value,unit,step=1)=>
    component(ctx,{id,label,min,max,default:value,unit,step},source)
  const tint=(id,label,lamp)=>nixiePicker(ctx,label,()=>{
    const s=ctx.s.look
    return s[id]??hex((moods[s.light]??moods.nocturne)[lamp][0])
  },(value,phase)=>ctx.edit(s=>s.look[id]=value,phase))
  const keyFlag=()=>[
    toggle('主光挡板',look.keyFlag===true,on=>ctx.edit(s=>{
      if(on)s.look.keyFlag=true
      else delete s.look.keyFlag
    },'commit',{panel:true})),
    look.keyFlag===true&&[
      info('用挡板遮挡部分光束。深度控制向内移动，偏移控制横向滑动。尺寸以光束直径为单位。'),
      ...keyFlagControls.map(c=>component(ctx,c,source)),
      nixiePicker(ctx,'挡板滤镜',()=>ctx.s.look.keyFlagColor??'#000000',
        (value,phase)=>ctx.edit(s=>s.look.keyFlagColor=value,phase)),
      info('黑色阻挡光线，白色让光线通过。颜色会对挡板后的光线进行滤色。')
    ]
  ]
  const spotlight=(role,name)=>{
    const flag=role+'Spot',point=role+'Target'
    const aim=()=>ctx.edit(s=>s.look[point]=target())
    const enable=toggle(name+'聚光灯',look[flag]===true,on=>ctx.edit(s=>{
      if(on){
        s.look[flag]=true
        s.look[point]??=target()
      }else delete s.look[flag]
    },'commit',{panel:true}))
    return [enable,look[flag]===true&&[
      button('将'+name+'对准视图中心',aim,'Focus','secondary fill'),
      role==='fill'&&control('fillAngle','补光旋转',-180,180,45,'°',.5),
      role==='fill'&&control('fillElevation','补光高度',-30,80,25,'°',.5),
      control(role+'Distance',name+'距离',25,300,60,'cm',.5),
      role==='key'&&control('keyDiameter','主光直径',0,keyDiameterLimit,0,'mm'),
      role==='key'&&info('更宽的主光会柔化皮肤上的投射阴影，接触阴影保持锐利。将直径设为零可恢复原始阴影。'),
      control(role+'Cone',name+'光束角',8,144,48,'°',.5),
      control(role+'Feather',name+'边缘柔化',0,100,12,'%'),
      role==='key'&&keyFlag()
    ],tint(role+'Color',name+'颜色',role)]
  }
  const reset=()=>ctx.edit(s=>{
    delete s.look.keyColor
    delete s.look.fillColor
    delete s.look.rimColor
    delete s.look.ambientColor
  })
  return div('',section(ctx,'特写灯光',[
    spot&&info('环绕视角时瞄准点保持固定。将新区域居中并重新对准即可移动灯光。'),
    spotlight('key','主光'),spotlight('fill','补光'),
    toggle('独立轮廓光',rim,on=>ctx.edit(s=>{
      if(on){
        // The first switch keeps the current lighting. Later switches
        // restore the separately authored direction and brightness.
        s.look.rimIndependent=true
        s.look.rimAngle??=s.look.lightAngle??0
        s.look.rimPower??=s.look.edgePower??100
      }else delete s.look.rimIndependent
    },'commit',{panel:true})),
    rim&&[
      control('rimAngle','轮廓光旋转',-180,180,0,'°',.5),
      control('rimElevation','轮廓光高度',-80,80,defaultRimElevation,'°',.5),
      control('rimPower','轮廓光强度',0,200,100,'%',.5),
      tint('rimColor','轮廓光颜色','edge')
    ],
    tint('ambientColor','环境光颜色','hemi'),
    button('使用场景颜色',reset,'RotateCcw','link')
  ],spot||rim),section(ctx,'指甲反射',[
    control('polishPower','指甲反射',0,200,0,'%'),
    info('工作室反射会跟随凸起手指甲和脚趾甲的圆弧表面。'),
    toggle('手指甲条形灯',strip,on=>ctx.edit(s=>{
      if(on)s.look.polishStrip=true
      else delete s.look.polishStrip
    },'commit',{panel:true})),
    strip&&info('开启主光聚光灯后，近距条形灯会跟随其瞄准点和距离。'),
    control('polishAngle','反射角度',-180,180,0,'°',reflectionStep(look.polishAngle)),
    control('polishElevation','反射高度',-80,80,28,'°',reflectionStep(look.polishElevation)),
    control('polishSize','反射大小',45,180,100,'%')
  ],look.polishPower>0),section(ctx,'背景',[
    toggle('纯色背景',!!look.backdrop,on=>ctx.edit(s=>{
      if(on)s.look.backdrop='#181818'
      else delete s.look.backdrop
    },'commit',{panel:true})),
    look.backdrop&&nixiePicker(ctx,'背景颜色',()=>ctx.s.look.backdrop,
      (value,phase)=>ctx.edit(s=>s.look.backdrop=value,phase))
  ],!!look.backdrop))
}
