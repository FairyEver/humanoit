import {stockingDetail} from './stocking-pack.js'
import {presetRegions} from './atelier.js'
import {setPleats} from './pleated-skirt.js'
import {validateGathers} from './pattern.js'
// Bind against the active document at each read. A save replaces the checkpoint
// while this inspector stays mounted. Imported items may have no checkpoint.
import {attr,button,div,h,info,pressed,readFile,row,section,select,slider,span,toggle,tool} from '../app/ui.js'
import {defaultRegion,editRegion,maxBandHeight,maxIndentation,packWardrobe,setBaseCoverage} from './wardrobe.js'
import {materialControls,shaderOptions,stockingFoldSlot} from './shader-settings.js'
import {damageHold,damageRegions,surfaceFamily,templates} from './definitions.js'
import {canUpgradeSheerKnit,upgradeSheerKnit} from './stocking-material.js'
import {isBandStack} from '../content/accessories.js'
import {toes} from '../extremities/controls.js'

const find=(state,id)=>state?.wardrobe?.items.find(item=>item.id===id)
const field=(key,label,min,max,step=1,unit='%',initial=0)=>({key,label,min,max,step,unit,default:initial})
const swatches=['#211f29','#494857','#384761','#406b63','#7f354a','#bd8d70','#ece3d8']

async function imageMap(file){
  if(!['image/png','image/webp','image/jpeg'].includes(file.type))throw Error('请选择 PNG、JPEG 或 WebP 图片。')
  if(file.size>24*1024*1024)throw Error('请选择小于 24 MB 的纹理。')
  const bitmap=await createImageBitmap(file,{colorSpaceConversion:'none'})
  try{
    const scale=Math.min(1,512/Math.max(bitmap.width,bitmap.height))
    const canvas=document.createElement('canvas')
    canvas.width=Math.max(1,Math.round(bitmap.width*scale))
    canvas.height=Math.max(1,Math.round(bitmap.height*scale))
    const context=canvas.getContext('2d')
    context.imageSmoothingQuality='high'
    context.drawImage(bitmap,0,0,canvas.width,canvas.height)
    const src=canvas.toDataURL('image/png')
    if(src.length>1500000)throw Error('该纹理超出贴图大小限制，请尝试更小的图片。')
    return src
  }finally{bitmap.close()}
}

function texture(ctx,label,value,write,builtIn){
  const image=h('img','garment-map')
  image.alt=''
  if(value)image.src=value
  const tip=builtIn?'使用自定义法线贴图。清除后恢复内置袜类纹理。':'PNG、JPEG 或 WebP · 缩放至 512 × 512 px'
  const load=button(value?'替换':builtIn?'内置':'加载贴图',async()=>{
    const file=await readFile('image/png,image/webp,image/jpeg')
    if(!file||!load.isConnected)return
    load.disabled=true
    try{
      const uri=await imageMap(file)
      if(load.isConnected)write(uri,'commit',true)
    }catch(e){ctx.notify(e.message||'无法打开该纹理。',true)}
    finally{load.disabled=false}
  },value?'':'Upload','secondary small',tip)
  attr(load,{'aria-label':'加载贴图：'+label})
  if(value)load.prepend(image)
  return row(label,div('garment-actions',load,value&&tool('X','清除 '+label,()=>write('','commit',true))),'read-row')
}

function color(ctx,label,read,write){
  const input=attr(h('input'),{type:'color','aria-label':label+' 颜色'})
  input.oninput=()=>write(input.value,'drag')
  input.onchange=()=>write(input.value,'end')
  const chips=swatches.map(hex=>{
    const chip=attr(button('',()=>write(hex),'','swatch',hex),{'aria-label':label+' '+hex})
    chip.style.backgroundColor=hex
    return chip
  })
  ctx.watch(()=>{
    const value=read()
    input.value=value
    chips.forEach((chip,i)=>pressed(chip,swatches[i]===value))
  })
  return div('color-row',span('line-label',label),div('swatches',chips,h('label','add-color',input)))
}

function number(ctx,description,read,write,options={}){
  const {step=1,key,label}=description
  const places=Math.max(0,Math.ceil(-Math.log10(step)))
  return slider(ctx,{...description,id:'garment-'+key},()=>read(ctx.s),write,{saved:read,places,aria:label,...options})
}

const physical=[
  field('weight','克重',10,1200,1,'g/m²',180),
  field('warp','经向刚度',0,100,1,'%',85),
  field('weft','纬向刚度',0,100,1,'%',75),
  field('shear','剪切刚度',0,100,1,'%',35),
  field('bend','弯曲',0,100,1,'%',25),
  field('damping','阻尼',0,100,1,'%',28),
  field('friction','摩擦',0,100,1,'%',45),
  field('thickness','碰撞厚度',.1,15,.1,'mm',2),
  {key:'selfCollision',type:'boolean',label:'自碰撞',default:true}
]
const contact=[
  field('width','带身宽度',4,80,.5,'mm',25),
  field('ratio','静息长度',40,150,1,'%',88),
  field('stiffness','刚度',0,200,1,'%',60),
  field('bulge','边缘隆起',0,100,1,'%',35),
  field('grip','抓力',0,100,1,'%',68),
  field('recovery','恢复时间',0,1000,5,'ms',160)
]

export function garmentFields(ctx,item,key,active){
  const ui=ctx.clothing,region=item.regions[key],id=item.id
  const edit=(fn,phase='commit',panel=false)=>ctx.edit(s=>{
    const target=find(s,id)
    if(!target)return
    fn(target,s)
    // Hidden layers skip the scene's mesh validation. Throw within the same
    // edit so the editor rolls back invalid spacing and knife-pleat changes.
    if(target.pattern&&(!target.visible||s.look.clothing===false))validateGathers(target.pattern)
  },phase,{panel})
  const preset=presetRegions(item)
  const initial=Object.fromEntries(Object.keys(item.regions).map(k=>[k,preset?.[k]??defaultRegion(item,k)]))
  const fields=(group,list)=>list.map(d=>{
    if(d.key==='pearlPullEdgeWidth'&&item.type==='stocking'&&region.material.shader==='hosiery')
      d={...d,unit:'',label:'拉伸边缘宽度'}
    const read=(s,k=key)=>find(s,id)?.regions[k]?.[group]?.[d.key]??initial[k][group]?.[d.key]??d.default
    if(item.type==='ribbon'&&key==='band'&&group==='fit'&&d.key==='height')
      return number(ctx,d,read,(value,phase)=>ui.ribbonHeight(id,value,phase))
    const write=(v,phase,panel)=>edit((target,s)=>{
      editRegion(target,key,group,d.key,v)
      if(d.type==='texture')packWardrobe(s.wardrobe)
    },phase,panel)
    switch(d.type){
      case 'color':return color(ctx,d.label,()=>read(ctx.s),write)
      case 'texture':return texture(ctx,d.label,read(ctx.s),write,stockingDetail&&(
        d.key==='wrinkleMap'&&stockingFoldSlot(item.type,key,region.material.shader)||
        d.key==='weaveNormalMap'&&item.type==='stocking'&&key!=='band'&&region.material.shader==='hosiery'))
      case 'boolean':return div('read-row',toggle(d.label,read(ctx.s),write))
      default:{
        // A whole-garment edit can touch several panels whose checkpoint
        // values differ. Undo that field without flattening local settings.
        const all=key==='whole'&&(group==='material'||group==='physical'||group==='damage')
        if(!all)return number(ctx,d,read,write)
        const regions=group==='damage'?damageRegions(item):Object.keys(item.regions)
        const keys=regions.filter(k=>Object.hasOwn(item.regions[k][group],d.key))
        return number(ctx,d,read,write,{
          saved:s=>keys.map(k=>read(s,k)),
          restore:base=>edit(target=>{
            for(const k of keys)editRegion(target,k,group,d.key,read(base,k))
          })
        })
      }
    }
  })
  const group=(name,content,open=true)=>section(ctx,name,content,open,null,'garment.'+active)
  if(surfaceFamily(item)==='jewelry'){
    if(active==='Material')return [group('金属',fields('material',[
      {key:'color',type:'color',label:'色调'},field('roughness','粗糙度',0,1,.01,''),
      field('metalness','金属度',0,1,.01,'')
    ]))]
    const fit=[field('height',item.digit?'沿指节高度':'脚踝高度',0,100),
      field('scale',item.digit?'带身宽度':'脚环高度',40,150),
      field('thickness','金属厚度',.5,4,.05,'mm'),
      field('roundness','圆度',0,100),
      field('clearance','间隙',0,5,.01,'mm')]
    if(isBandStack(item.accessory.design))fit.push(field('bandShadow','饰带阴影',0,100))
    if(toes.includes(item.digit))fit.push(field('inclination','饰带倾斜',-15,15,.5,'°'))
    if(!item.digit||item.accessory.design.paths.length)fit.push(field('turn','旋转',-180,180,1,'°'))
    return [group('佩戴位置',fields('fit',fit))]
  }
  const contents=[]
  if(active==='Material'){
    const shader=region.material.shader
    contents.push(div('garment-shader',row('着色器',select('服装着色器',shaderOptions,shader,
      v=>edit(target=>editRegion(target,key,'material','shader',v),'commit',true)),'read-row')))
    if(canUpgradeSheerKnit(item))contents.push(div('garment-shader',
      button('升级针织响应',()=>edit(upgradeSheerKnit,'commit',true),'RefreshCw','secondary small',
        '对该服装所有薄透针织区域应用拉伸变薄效果，可通过撤销恢复原始外观。')))
    for(const part of materialControls(shader,region.material.knitVersion)){
      contents.push(group(part.group,fields('material',part.fields),['表面','织纹','织物表面'].includes(part.group)))
    }
  }else if(active==='Contact'){
    const on=region.contact.enabled
    const enabled=toggle('压入皮肤',on,value=>edit(target=>editRegion(target,key,'contact','enabled',value),'commit',true))
    contents.push(group('弹性',[enabled,...fields('contact',contact.slice(0,3))]))
    if(on)contents.push(group('皮肤响应',[
      ...fields('contact',[field('depth','最大压痕',0,maxIndentation(item.type,key),.1,'mm',2.5)]),
      ...fields('contact',contact.slice(3).filter(d=>!item.pattern&&item.type!=='suntunic'||!['grip','recovery'].includes(d.key))),
      info(item.type==='skirt'||item.type==='suntunic'?'腰部随身体贴合。静息长度低于 100% 会产生压力。':
        item.pattern?'请先在版型中固定一条边，再在贴合中启用弹性边。将静息长度缩短至 100% 以下即可贴合身体。':
          '拉起一段带身，观察下方皮肤的恢复情况。')
    ]))
  }else if(active==='Damage'){
    const on=region.damage.enabled
    const enabled=toggle('允许抽丝',on,value=>edit(target=>editRegion(target,key,'damage','enabled',value),'commit',true))
    const staged=item.damageProfile==='staged'
    const profile=select('破损配置',[['classic','经典'],['staged','渐进']],staged?'staged':'classic',
      value=>edit(target=>{target.damageProfile=value},'commit',true))
    contents.push(group('针织强度',[
      row('服装配置',profile,'read-row'),
      enabled,
      ...(!stockingDetail?[info('仅支持基础破洞。请在「设置 → 资源包」中安装 Stocking detail 以获得花纹破洞、织纹与褶皱。')]:[]),
      ...(on?fields('damage',[field('threshold','断裂长度',101,500,1,'%',190),
        staged?damageHold:field('rate','破损速率',.1,50,.1,'/s',4)]):[]),
      info(!on?'已有的破洞仍会显示，且仍可修复。':
        staged?'拉伸超过上限并保持。中途松开会产生抽丝，继续保持则会撕开针织。':
          '拉伸超过断裂长度以累积破损。100% 为原始长度。')
    ]))
  }else if(item.type==='sunveil'||item.type==='suntunic'){
    if(key==='whole')contents.push(group('剪裁',fields('fit',[
      field('length',item.type==='sunveil'?'拖尾长度':'上衣长度',75,125),
      field('ease','外扩',-20,30)])))
    if(key==='veil')contents.push(group('披裹',fields('fit',[
      field('height','面纱高度',0,100),
      {key:'longWrap',label:'长围巾 (4.4 × 0.9 m)',type:'boolean',default:false}
    ])))
    if(key==='whole'){
      const controls=item.type==='sunveil'?physical:physical.filter(d=>!['friction','selfCollision'].includes(d.key))
      contents.push(group('垂坠',fields('physical',controls)))
    }
  }else if(templates[item.type]?.slot){
    const dimensions={
      ease:item.type==='cargo'?['松量',-8,36]:['松量',-5,16],height:[item.type==='knitCrew'?'前塞':'高度',0,100],
      length:item.type==='cargo'?['长度',62,108]:['长度',85,115],scale:['缩放',85,115],tilt:['倾斜',-18,18,1,'°'],
      clearance:['间隙',0,5,.1,'mm'],offset:['偏移',0,item.type==='lockChain'?50:14,.5,'mm'],
      thickness:['厚度',.5,4,.05,'mm'],roundness:['褶深',0,100],
      turn:['旋转',-180,180,1,'°'],stretch:['拉伸',80,120]
    }
    const list=Object.keys(region.fit).map(k=>k==='fine'
      ?{key:k,label:'细双股',type:'boolean',default:false}
      :field(k,...dimensions[k]))
    if(list.length)contents.push(group(region.name,fields('fit',list)))
    if(templates[item.type].fitted&&['whole','body','sleeves'].includes(key)){
      contents.push(group('面料属性',[
        ...fields('physical',physical),
        info('更改后由 NeDO 对服装定型。烘焙垂坠以在本项目中保留效果。')
      ],key==='body'))
    }
  }else if(item.type==='sandTop'||item.type==='sandShorts'){
    const top=item.type==='sandTop'
    const dimensions={
      whole:[field('ease','松量',-4,18),field('offset','间隙',3,14,.5,'mm',3),
        field('length',top?'衣身长度':'裤长',top?80:92,top?115:130,1,'%',100)],
      sleeves:[field('ease','袖部松量',-5,25),field('length','袖长',75,103,1,'%',100)],
      cuffs:[field('length','袖口长度',50,150,1,'%',100)],
      waistband:[field('height','腰高',0,100,1,'%',50)]
    }
    if(dimensions[key])contents.push(group(region.name,fields('fit',dimensions[key])))
  }else if(item.type==='jacket'||item.type==='sweater'){
    const dimensions={
      whole:[field('ease','松量',-5,30),field('offset','间隙',1,22,.5,'mm',5),field('length','衣身长度',80,115,1,'%',100)],
      sleeves:[field('ease','袖部松量',-5,30),field('length','袖长',70,110,1,'%',100)],
      cuffs:[field('length','袖口长度',50,150,1,'%',100)],
      neckline:[field('tilt','落肩',-2,18,1,'°',12),field('height','翻折宽度',55,100,1,'%',100)],
      collar:[field('height','领座高度',30,100,1,'%',100)],
      bow:[field('scale','领结大小',40,155,1,'%',100)],
      backTie:[field('scale','后系带大小',40,155,1,'%',100)]
    }
    if(dimensions[key])contents.push(group(region.name,fields('fit',dimensions[key])))
    if(['whole','bodice','sleeves'].includes(key))contents.push(group('面料属性',[
      ...fields('physical',physical),info('烘焙垂坠以应用更改。衣身与衣袖支持分别设置。')
    ],key==='bodice'))
  }else if(item.pattern){
    const selection=ui.draftSelection
    const panelId=key==='whole'?selection?.panel:key
    const panel=target=>target?.pattern?.panels.find(p=>p.id===panelId)
    const source=panel(item)
    const edge=selection&&selection.panel===panelId?selection.edge:null
    const position=(accessor,d,factor=1)=>number(ctx,d,s=>(accessor(find(s,id))?.[d.key]??d.default/factor)*factor,
      (v,phase)=>edit(target=>{accessor(target)[d.key]=v/factor},phase))
    if(source&&source.points[edge]){
      const line=target=>panel(target)?.points[edge]
      const elastic=target=>line(target)?.elastic
      const enabled=elastic(item)?.enabled
      const on=toggle('弹性边',enabled,value=>edit(target=>{
        line(target).elastic={ratio:.95,strength:.7,...elastic(target),enabled:value}
      },'commit',true))
      contents.push(group('边 '+(edge+1),[on,...(enabled?[
        position(elastic,field('ratio','静息长度',10,200,1,'%',95),100),
        position(elastic,field('strength','强度',0,100,1,'%',70),100)
      ]:[])]))
    }
    if(source)contents.push(group('排列 · '+source.name,[
      position(panel,field('offsetX','横向',-1000,1000,1,'mm')),
      position(panel,field('offsetY','提升',-1000,1000,1,'mm')),
      position(panel,field('offsetZ','前移',-1000,1000,1,'mm')),
      position(panel,field('rotation','旋转',-180,180,1,'°'))
    ]))
    if(key==='whole')contents.push(group('服装尺寸',fields('fit',[
      {key:'autoSize',label:'适配身体尺寸',type:'boolean',default:item.type!=='custom'},
      field('ease','松量',-50,100),field('length','长度',25,250,1,'%',100),
      field('offset','间隙',0,50,.1,'mm',3)
    ])))
    if(key==='whole')contents.push(group('工作室基础层',[
      row('替换',select('替换工作室基础层',[
        ['none','不替换'],['top','上装'],['bottom','下装'],['both','两者']
      ],item.baseCoverage??'none',v=>edit(target=>setBaseCoverage(target,v),'commit',true)),'read-row'),
      info('显示时，此服装会遮挡工作室连体衣的所选部位。请从各方向检查开口。')
    ]))
    if(item.type==='skirt'&&key==='whole'){
      const folds=target=>target?.pattern?.pleats
      const eligible=item.pattern.panels.every(p=>p.points.length===6)
      contents.push(group('褶皱',[
        toggle('刀褶',!!folds(item),v=>edit(target=>setPleats(target,v),'commit',true)),
        ...(!eligible?[info('刀褶需要六点式半身裙版块。编辑后的轮廓将使用普通垂坠。')]:
          folds(item)?[
            position(folds,field('count','褶数',8,32,2,'',16)),
            position(folds,field('depth','褶深',3,45,1,'mm',28)),
            position(folds,field('press','折痕强度',0,100,1,'%',85)),
            position(folds,field('stitch','缝固',0,250,5,'mm',105)),
            position(folds,field('hem','翻折下摆',0,60,1,'mm',22)),
            info('缝固从腰部固定褶皱。翻折下摆增加底部克重与刚度。将任一项设为零即可移除。')
          ]:[])
      ]))
    }
    const distance=s=>panel(find(s,id))?.spacing
    const setDistance=(v,phase='commit')=>edit(target=>{
      if(v==null)delete panel(target).spacing
      else panel(target).spacing=v
    },phase,v==null||source.spacing==null)
    contents.push(group('模拟',[
      position(target=>target?.pattern,field('spacing','粒子间距',5,100,1,'mm',item.type==='dress'?34:30)),
      ...(source?[
        toggle('自定义裁片间距',source.spacing!=null,value=>setDistance(value?find(ctx.s,id).pattern.spacing:undefined)),
        ...(source.spacing!=null?[number(ctx,field('panelSpacing','裁片间距',5,100,.1,'mm',item.pattern.spacing),
          s=>distance(s)??find(s,id)?.pattern?.spacing??item.pattern.spacing,setDistance,
          {saved:distance,restore:base=>setDistance(distance(base))})]:[])
      ]:[]),
      info(item.pattern.pleats&&item.pattern.panels.every(p=>p.points.length===6)
        ?'刀褶在各裁片间共享行。所需的最细行应用于整条半身裙。'
        :'较小间距会增加细节并延长模拟时间。缝线两侧采用较高的针数。')
    ]))
    contents.push(group('面料属性',[
      ...fields('physical',physical.filter(f=>!['selfCollision','friction'].includes(f.key))),
      info('NeDO 使用固定的摩擦与自碰撞设置。烘焙垂坠以更新贴合。')
    ],false))
  }else{
    if(key==='band'&&item.type==='stocking'&&item.side==='both'){
      const high=!!region.fit.highTop
      contents.push(group('覆盖范围',[toggle('高腰连裤袜',high,value=>edit(target=>{
        target.regions.band.fit.highTop=value
      },'commit',true)),...(high?[info('针织部分延伸至裙下，两条大腿带被隐藏。')]:[])]))
    }
    if(key==='band'&&!(item.side==='both'&&region.fit.highTop))contents.push(group('带身位置',fields('fit',[
      field('height','高度',0,maxBandHeight(item.type),.1,'%',item.type==='stocking'?54:72),
      field('tilt','倾斜',-18,18,.1,'°')
    ])))
    if(key==='bow')contents.push(group('蝴蝶结位置',fields('fit',[
      {key:'fan',label:'展开蝴蝶结',type:'boolean',default:false},
      field('scale','大小',20,220,1,'%',100),field('turn','绕腿旋转',-180,180,1,'°')
    ])))
    if(key==='whole')contents.push(group('贴合身体',fields('fit',[
      field('offset','间隙',.25,5,.05,'mm',initial.whole.fit.offset),field('stretch','拉伸',25,200,1,'%',100)
    ])))
  }
  return contents
}
