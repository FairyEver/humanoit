import {sculptOffsets} from '../app/sculpt-offsets.js'
import {proportions,editProportions} from '../epic/proportions.js'
import {contourControls} from '../epic/contour.js'
import {localControls} from '../epic/sculpt.js'
import {designControls,identityBase} from '../epic/design.js'
import {breastControls,physicsControls,physicsSettings,regionSettings} from '../epic/breasts.js'
import {gluteControls} from '../epic/glutes.js'
import {digitControls} from '../extremities/controls.js'
import {handFields,sourceHandDetail} from '../extremities/hand-detail.js'
import {footFields,sourceFootDetail} from '../extremities/foot-detail.js'
import {neckFitControls} from '../survey/neck.js'
import {smoothRegions} from '../head/smoothing.js'
import {anatomy} from '../head/anatomy.js'
import {allPresets} from '../head/catalog.js'
import {crownControls,smileControls} from '../head/dental-identity.js'
import {Color} from 'three'
import {appearanceControls} from '../portrait/complexion.js'
import {creatorEyesOn,editedPair,eyeLimits,eyeSide} from '../portrait/creator-eyes.js'
import {eyeFields,eyeLook,paintEye} from '../portrait/eye-settings.js'
import {skinGroups} from '../skin/parameters.js'
import {isRigged} from '../rig/modes.js'
import {CommandError} from './errors.js'

const sides=['left','right']
const surfaces=[
  ['hand','手部表面',handFields,sourceHandDetail],
  ['foot','足部表面',footFields,sourceFootDetail]
]
const headFields=[
  ['scale','头部缩放',.8,1.3],['detailScale','整体增量',0,1],
  ['neckInfluence','面部对颈部的影响',0,1],['globalDelta','身份强度',0,2]
].map(([id,label,min,max])=>({id,label,min,max,step:.01,default:1}))

// Use the same sRGB values as the color pickers. The temporary hex string
// belongs to this batch so one channel cannot overwrite an earlier edit.
function materialColors(add,look,face){
  function rgb(prefix,group,label,hex,paint){
    if(!/^#[0-9a-f]{6}$/i.test(hex))return
    for(const [index,name] of ['red','green','blue'].entries()){
      const start=1+2*index
      const field={id:name[0],label:label+' · '+({red:'红',green:'绿',blue:'蓝'}[name]),min:0,max:255,unit:'sRGB'}
      add(prefix,group,field,parseInt(hex.slice(start,start+2),16),value=>{
        hex=hex.slice(0,start)+value.toString(16).padStart(2,'0')+hex.slice(start+2)
        paint(hex,index)
        look.shade='studio'
      },false)
    }
  }
  rgb('skin.baseColor','皮肤','基础颜色',look.skin,hex=>look.skin=hex)
  if(!face)return
  for(const {id,label,group,type,default:initial} of appearanceControls){
    if(type==='color'&&(group==='Brows'||group==='Lips'))
      rgb('appearance.'+id,group,label,look[id]??initial,hex=>look[id]=hex)
  }
  for(const side of sides){
    const prefix='iris.'+side
    if(!creatorEyesOn(look)){
      const group='程序化虹膜 · '+(side==='left'?'左':'右'),eye=eyeLook(look,side)
      for(const [id,key] of [['color','eyeColor'],['innerColor','eyeInnerColor']]){
        const field=eyeFields[key]
        rgb(prefix+'.'+id,group,field.label,eye[key]??field.default,hex=>paintEye(look,side,key,hex))
      }
      const mix=eyeFields.eyeInnerMix
      add(prefix,group,{...mix,id:'innerMix',unit:'%'},eye.eyeInnerMix??mix.default,value=>{
        paintEye(look,side,'eyeInnerMix',value)
        look.shade='studio'
      },false)
      continue
    }

    // Creator colors live in its existing palette and linear tint vectors.
    // Keep the active pattern, independent eye settings and prepared maps.
    const group='创作者虹膜 · '+(side==='left'?'左':'右')
    const iris=()=>look.creatorEyes[eyeSide(side)].Iris
    function set(key,value){
      look.creatorEyes=editedPair(look.creatorEyes,side,'Iris',{[key]:value})
      look.shade='studio'
    }
    for(const id of ['PrimaryColorU','PrimaryColorV','SecondaryColorU','SecondaryColorV',
      'ColorBlend','ColorBlendSoftness','GlobalSaturation']){
      const [min,max]=eyeLimits.Iris[id]
      const label=id.replace(/([a-z])([A-Z])/g,'$1 $2')
      add(prefix,group,{id,label,min,max,step:.001},iris()[id],value=>set(id,value),false)
    }
    for(const [id,key,label] of [['tint','GlobalTint','虹膜色调'],['ringColor','LimbalRingColor','环带颜色']]){
      const hex='#'+new Color().fromArray(iris()[key]).getHexString()
      rgb(prefix+'.'+id,group,label,hex,(color,index)=>{
        const vector=[...iris()[key]]
        vector[index]=new Color(color).toArray()[index]
        set(key,vector)
      })
    }
  }
}

// Only editor-owned keys and writers enter this registry. The requested ID
// is an opaque Map key, never a user-supplied path into a project.
export function controlCatalog(ctx,changes=[]){
  const {s,body:b,model:m,bounds}=ctx,locked=isRigged(s)
  const entries=new Map()
  function add(prefix,group,c,value,write,readOnly=locked){
    const id=prefix+'.'+c.id
    if(entries.has(id))throw Error('重复的滑块定义 '+id)
    const info={id,label:c.label,group,unit:c.unit??'',min:c.min,max:c.max,step:c.step??1,value,readOnly}
    entries.set(id,{info,write})
  }
  function fields(prefix,group,items,record,readOnly=locked){
    for(const c of items)add(prefix,group||c.group,c,record[c.id]??c.default??0,v=>record[c.id]=v,readOnly)
  }

  for(const c of b.controls){
    const {id}=c
    add('body',c.group,{...c,...bounds[id],unit:c.metric?'cm':''},
      s.targets[id]??(m.creatorValues||m.values)[id],v=>s.targets[id]=v,!!(locked||ctx.fixed||c.diagnostic))
  }
  if(s.engine==='epic'){
    if(!ctx.fixed){
      for(const [prefix,key,items] of [['proportion','proportions',proportions],['contour','localContours',contourControls]]){
        for(const c of items)add(prefix,c.group??'比例',c,s.detail[key]?.[c.id]??0,v=>{
          const values=key==='proportions'?editProportions(s.detail):(s.detail[key]??={})
          values[c.id]=v
        })
      }
    }
    if(!ctx.fixed&&ctx.runtime?.athletic)fields('bodyDetail','定义',[
      {id:'muscleDefinition',label:'肌肉轮廓',min:0,max:100,unit:'%'}
    ],s.detail)
    const {native,presets,rawNames}=b
    if(!ctx.fixed&&!ctx.file&&!s.prior&&!s.layers.length&&native?.identityNames&&Object.hasOwn(presets,s.preset)){
      const defaults=designControls[s.preset]??{}
      const seed=s.sourceRaw?identityBase(native,presets,s.preset):null
      for(const id of native.identityNames.filter(k=>k.startsWith('local_'))){
        const index=rawNames.indexOf(id)
        const value=seed?s.sourceRaw[index]-seed[index]:defaults[id]??0
        add('identity','区域身份',{id,label:id.slice(6).replaceAll('_',' '),min:-3,max:3,step:.01},value,v=>{
          const original=s.sourceRaw??native.identityControls(identityBase(native,presets,s.preset),defaults)
          s.sourceRaw=Array.from(native.identityControls(original,{[id]:v-value}))
          s.prior=null
        })
      }
    }
    for(const [id,label,min=-100,max=100] of localControls)
      add('sculpt','身体雕刻',{id,label,min,max,unit:'%'},s.detail[id]??0,v=>{s.custom=true;s.detail[id]=v})
    for(const [id,[label,min,max]] of Object.entries(sculptOffsets))
      add('offset','身体偏移',{id,label,min,max,unit:'mm',step:.1},s.detail.survey?.[id]??0,v=>{
        s.custom=true
        const survey=s.detail.survey??={}
        survey[id]=v
      })
    if(!ctx.fixed)for(const [key,items] of [['breasts',breastControls],['glutes',gluteControls]]){
      for(const side of sides)for(const c of items)
        add(key+'.'+side,(key==='breasts'?'胸部':'臀部')+' '+(side==='left'?'左':'右'),c,s.detail[key]?.[side]?.[c.id]??0,v=>{
          const shape=s.detail[key]??={}
          shape.physics??=physicsSettings()
          const values=shape[side]??={}
          values[c.id]=v
          const next=regionSettings(shape,items)
          if(next)s.detail[key]=next
          else delete s.detail[key]
        })
      for(const c of physicsControls)add(key+'.physics',(key==='breasts'?'胸部':'臀部')+' 物理',{...c,min:0,max:100,unit:'%'},
        s.detail[key]?.physics?.[c.id]??c.default,v=>{
          const shape=s.detail[key]??={}
          shape.physics=physicsSettings(shape.physics)
          shape.physics[c.id]=v
        })
    }
    for(const side of sides){
      const get=(id,initial=0)=>s.digits[side][id]??s.digits[id]??initial
      // Validate one atomic batch against its final switch, independent of
      // order. Keep the original values for stale-read checks and undo.
      const enabled=id=>changes.find(c=>c.id==='digits.'+side+'.'+id)?.value??get(id)
      const fingerPlates=enabled('fingerPlates'),toePlates=enabled('toePlates')
      for(const c of digitControls){
        const plateOff=(c.plate&&c.id!=='toePlates'&&!toePlates)||(c.fingerPlate&&c.id!=='fingerPlates'&&!fingerPlates)
        add('digits.'+side,c.area+' '+(side==='left'?'左':'右')+' · '+c.group,c,get(c.id,c.default),v=>s.digits[side][c.id]=v,
          !!((locked&&c.kind==='shape')||plateOff))
      }
      for(const [part,label,items,source] of surfaces){
        const key=part+'Detail'
        for(const c of items)add(part+'.'+side,label+' '+(side==='left'?'左':'右'),c,
          s.look[key]?.[side]?.[c.id]??source[side][c.id],v=>{
            const detail=s.look[key]??={}
            const values=detail[side]??={...source[side]}
            values[c.id]=v
          },false)
      }
    }
  }
  if(b.head){
    const h=s.head
    fields('head','头部参数',headFields,h)
    for(const c of neckFitControls)add('neckFit','颈部贴合',c,h.neckFit?.[c.id]??0,v=>{
      if(v)(h.neckFit??={})[c.id]=v
      else if(h.neckFit){
        delete h.neckFit[c.id]
        if(!Object.keys(h.neckFit).length)delete h.neckFit
      }
    })
    for(const id of smoothRegions){
      const c={id,label:id[0].toUpperCase()+id.slice(1),min:0,max:100,unit:'%'}
      add('smoothing','区域平滑',c,h.smoothing?.[id]??0,v=>(h.smoothing??={})[id]=v)
    }
    for(const c of b.head.controls)add('face',c.group,c,h.values[c.id]??allPresets[h.preset]?.values?.[c.id]??0,v=>h.values[c.id]=v)
    for(const [group,items] of Object.entries(anatomy))for(const c of items){
      const read=side=>h.anatomy?.[side]?.[c.id]??0
      const gap=c.paired?Math.abs(read('left')-read('right'))/2:0
      for(const side of c.paired?['both']:sides){
        const active=c.paired?sides:[side]
        const value=active.reduce((sum,k)=>sum+read(k),0)/active.length
        add('anatomy.'+side,group+' '+(side==='left'?'左':'右'),{...c,min:gap-100,max:100-gap,step:.5},value,v=>{
          for(const k of active){
            const map=((h.anatomy??={})[k]??={}),next=read(k)+(v-value)
            if(next)map[c.id]=next
            else delete map[c.id]
          }
        },locked||gap>=100)
      }
    }
    fields('expression','',b.head.expressions,h.expression,false)
    for(const [i,id] of b.head.rawControls.entries())add('activation','绑定表情',{id,label:id,min:0,max:1,step:.01},
      h.rawExpression[id]??m.head?.raw?.[i]??0,v=>h.rawExpression[id]=v,false)
    for(const c of [...b.head.teethControls,...crownControls])
      add('teeth','牙齿特征',c,h.teeth[c.id]??0,v=>{
        if(c.id==='variation')delete h.teeth.variant
        h.teeth[c.id]=Math.fround(v)
      })
    for(const c of smileControls)add('smile','微笑样式',c,h.smileStyle?.[c.id]??0,v=>(h.smileStyle??={})[c.id]=v)
  }
  for(const {name,controls} of skinGroups)fields('skin',name,controls,s.look,false)
  fields('appearance','',appearanceControls.filter(c=>c.type==='range'&&c.group!=='Skin'),s.look,false)
  materialColors(add,s.look,s.engine==='epic'&&b.head)
  return entries
}

export function listControls(catalog,{ids,query='',offset,limit}){
  const term=query.toLowerCase()
  const all=ids?ids.map(id=>lookup(catalog,id)):[...catalog.values()]
  const matches=all.map(e=>e.info).filter(c=>(c.id+' '+c.label+' '+c.group).toLowerCase().includes(term))
  return {total:matches.length,offset,controls:matches.slice(offset,offset+limit)}
}
function lookup(catalog,id){
  const entry=catalog.get(id)
  if(!entry)throw new CommandError('未知滑块。请先列出当前控件。')
  return entry
}
export function setControls(ctx,changes){
  const catalog=controlCatalog(ctx,changes),seen=new Set(),writers=[]
  for(const {id,value,expected} of changes){
    const {info,write}=lookup(catalog,id)
    if(seen.has(id))throw new CommandError('批次中存在重复的滑块 ID。')
    seen.add(id)
    if(expected!==undefined&&expected!==info.value)
      throw new CommandError('滑块已变化：'+id+'。请重新读取控件后再编辑。')
    if(info.readOnly)throw new CommandError('滑块当前已锁定：'+id)
    if(!Number.isFinite(value)||value<info.min||value>info.max)
      throw new CommandError('数值超出滑块范围：'+id)
    if((id.endsWith('.fingerPlates')||id.endsWith('.toePlates'))&&value!==0&&value!==100)
      throw new CommandError(id+' 的值应为 0 或 100')
    if(info.step===1&&!Number.isInteger(value))throw new CommandError('应为整数：'+id)
    writers.push(()=>write(value))
  }
  const state=ctx.s
  const resetFit=changes.some(({id})=>id.startsWith('identity.'))
  const measure=resetFit||changes.some(({id})=>id.startsWith('body.'))
  ctx.edit(()=>{for(const write of writers)write()},'commit',{panel:true,measure,resetFit})
  // The editor restores a fresh state object on failed or rig-locked edits.
  if(ctx.s!==state)throw new CommandError('编辑器拒绝了此批次。请检查绑定和当前约束。')
  return {applied:changes.map(({id,value})=>({id,value}))}
}
