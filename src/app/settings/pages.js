import {packagesPage} from './packages.js'
import {attr,button,choose,div,fmt,h,info,pressed,select,span,titleRow,toggle} from '../ui.js'
import {captureSizes,textureSizes,units} from '../preferences.js'
import {companionPage} from './companion.js'
import {mcpPage} from './mcp.js'
import {web} from '../../platform/host.js'
import {cameraPanel} from '../camera-panel.js'
import {pipelinePicker} from '../pipeline-dialog.js'
import {bindColors} from '../nixie/color.js'
import {routines} from '../../motion/routines.js'
import {defaultTint} from '../../studio/base-layer.js'

function option(label,control,help){
  return div('setting-row',div('',h('h3','',label),help&&info(help)),control)
}
function check(label,value,change,help){
  return div('setting-check',toggle(label,value,change),info(help))
}
function editor(ctx,draft,change){
  const height=ctx.stage.figure.geometry.boundingBox.max.y*100
  const readout=h('output')
  const sample=div('settings-ruler',div('split',span('','当前身高'),readout),div('settings-ticks'))
  const buttons=choose('测量单位',{cm:'厘米',mm:'毫米',in:'英寸'},draft.units,value=>{
    change('units',value)
    refresh()
  })
  function refresh(){
    for(const b of buttons.children)pressed(b,b.dataset.id===draft.units)
    const factor={mm:10,cm:1,in:1/2.54}[draft.units]
    readout.textContent=fmt(height*factor,draft.units==='mm'?0:1)+' '+draft.units
  }
  refresh()
  const reset=button('重置面板宽度',()=>{
    change('toolsleftWidth',0)
    change('propertiesrightWidth',0)
    reset.disabled=true
    reset.lastChild.textContent='默认宽度'
  },'RotateCcw','secondary')
  reset.disabled=!draft.toolsleftWidth&&!draft.propertiesrightWidth
  return div('settings-editor',h('h3','','测量单位'),buttons,sample,
    check('显示滑块范围',draft.showEnds,v=>change('showEnds',v),
      '在体形滑块下方显示最小值和最大值。'),
    option('工作区',reset,'角色编辑器与属性面板。'),
    check('收起角色编辑器',draft.toolsCollapsed,v=>change('toolsCollapsed',v),
      '工具栏收起时仍显示各区段图标。'))
}

function bodyRanges(draft,change){
  const write=(key,value)=>change('ranges',{...draft.ranges,[key]:value})
  const slider=attr(h('input'),{type:'range',min:1,max:5,step:.1,'aria-label':'范围倍率'})
  const output=h('output')
  slider.value=draft.ranges.multiplier
  const update=()=>output.textContent=fmt(slider.valueAsNumber,1)+'×'
  slider.oninput=()=>{write('multiplier',slider.valueAsNumber);update()}
  update()
  const multiplier=div('settings-multiplier',div('split',span('','范围倍率'),slider,output),
    info('超出训练范围的目标值可能与实际贴合后的测量结果不同。'))
  multiplier.hidden=!draft.ranges.unlock
  return div('',
    check('显示测量值',draft.ranges.showMeasurements,v=>write('showMeasurements',v),'为固定的目标显示测量参考线。'),
    check('按身高缩放范围',draft.ranges.scaleByHeight,v=>write('scaleByHeight',v),'根据角色身高调整目标范围上限。'),
    check('解锁体形范围',draft.ranges.unlock,v=>{write('unlock',v);multiplier.hidden=!v},'扩展体形滑块的取值范围。'),
    multiplier)
}

function fabric(ctx,draft,change,studio){
  const name=studio?'工作室连体衣':'基础层'
  const color=attr(h('input'),{type:'color','aria-label':name+'颜色'})
  const hex=attr(h('input','base-hex'),{type:'text','aria-label':name+'十六进制颜色',maxlength:7,spellcheck:false})
  const opacity=attr(h('input'),{type:'range',min:0,max:100,step:1,'aria-label':'着色不透明度'})
  const percent=h('output')
  function refresh(){
    color.value=studio?draft.studioOnePiece.color:draft.baseLayerColor??ctx.s.look.skin
    hex.value=color.value.toUpperCase()
    if(studio){
      opacity.value=draft.studioOnePiece.opacity
      percent.textContent=opacity.value+'%'
      opacity.setAttribute('aria-valuetext',percent.textContent)
    }
  }
  function apply(value){
    if(studio)change('studioOnePiece',value===null?defaultTint:{color:value,opacity:opacity.valueAsNumber})
    else change('baseLayerColor',value)
    refresh()
  }
  color.oninput=opacity.oninput=()=>apply(color.value)
  hex.oninput=()=>{
    const value=hex.value.trim().replace(/^#/,'')
    if(/^[0-9a-f]{6}$/i.test(value))apply('#'+value.toLowerCase())
  }
  hex.onchange=refresh
  hex.onkeydown=e=>{if(e.key==='Enter')hex.blur()}
  refresh()
  const panel=div('base-layer-settings',titleRow(studio?'布料着色':'导出基础层',
    button(studio?'重置着色':'重置颜色',()=>apply(null),'RotateCcw','link')),
    div('split',span('',studio?'着色颜色':'上衣与短裤'),div('swatches',h('label','add-color',color),hex)),
    studio&&div('split tint-opacity',span('','着色不透明度'),opacity,percent),
    info(studio?'在“全身”视图中关闭“显示服装”，即可预览不透明布料上的着色效果。':
      '应用于贴图导出中的贴合层。重置后跟随各角色的肤色。'))
  bindColors(panel)
  return panel
}

// Both the viewport inspector and the application dialog use these fields.
export function viewportPages(ctx,draft,change){
  const epic=ctx.s.engine==='epic'
  const routineNames={standard:'标准',quiet:'安静待机',expressive:'表情丰富'}
  const routineChoices=Object.fromEntries(Object.entries(routines).map(([id,item])=>[id,{...item,label:routineNames[id]??item.label}]))
  const flag=(key,label,description)=>check(label,draft[key],v=>change(key,v),description)
  return [
      {id:'overlays',title:'叠加层',fields:['ruler','allBones'],aliases:'guides pose skeleton bones',
        content:div('',flag('ruler','身高标尺','在全身视图中于角色旁显示刻度尺。'),
          flag('allBones','在绑定视图中显示所有关节','在绑定视图和骨骼工具中包含次级关节。'))},
      {id:'camera',title:'相机',fields:['camera'],project:true,aliases:'lens fov clipping projection zoom orbit',
        content:cameraPanel(ctx,draft,change)},
      {id:'studio',title:'工作室连体衣',fields:['studioOnePiece'],aliases:'clothing suit colour',
        content:fabric(ctx,draft,change,true)},
      epic&&{id:'playback',title:'播放',fields:['routine','sitting.fullBake'],aliases:'animation motion dynamic preview cache',
        content:div('',option('预览动态',select('预览动态',routineChoices,draft.routine,v=>change('routine',v)),'“体形”中的 5 秒循环。'),
          flag('sitting.fullBake','播放前烘焙完整片段','先缓存整个“坐姿”片段。关闭后可更快开始播放，但可能出现暂停。'))}
  ].filter(Boolean)
}

// Pages own their controls and searchable aliases. The dialog retains the
// mounted controls across navigation, including partially typed values.
export function settingsPages(ctx,session,integrations,changed){
  const {draft}=session
  function change(key,value){session.change(key,value);changed()}
  const epic=ctx.s.engine==='epic'
  const flag=(key,label,description)=>check(label,draft[key],v=>change(key,v),description)
  const size=(key,label,choices)=>select(label,choices,draft[key],v=>change(key,+v))
  return [
    {title:'常规',icon:'SlidersHorizontal',pages:[
      {id:'editor',title:'编辑器',fields:['units','showEnds','toolsCollapsed','toolsleftWidth','propertiesrightWidth'],aliases:'measurements cm mm in inches centimeters millimeters range limits',
        content:editor(ctx,draft,change)},
      epic&&{id:'ranges',title:'体形范围',fields:['ranges'],project:true,aliases:'pins bounds',
        content:bodyRanges(draft,change)}
    ]},
    {title:'视口',icon:'Monitor',pages:[
      {id:'advanced',title:'高级',fields:['fill'],project:true,aliases:'preview full fill render pipeline realistic anime face rig shader',
        content:pipelinePicker(ctx,fn=>fn(),{draft,change})},
      ...viewportPages(ctx,draft,change)
    ]},
    {title:'导出',icon:'Download',pages:[
      {id:'usage',title:'素材使用',fields:['hideResearchHair'],aliases:'license terms commercial SAFE-Hair research',
        content:div('',flag('hideResearchHair','隐藏仅限研究的发型',
          '隐藏 SAFE-Hair 贴合及其已保存的发型。已有项目会保留其发型；导出模型前请移除或替换。'),
          div('setting-row',div('',h('h3','','商业项目'),
            info('请分别核查角色数据、服装和导入素材的授权。'),
            attr(h('a','asset-credits','许可与致谢'),{href:'./licenses/index.html#exports',target:'_blank',rel:'noopener'}))))},
      {id:'capture',title:'图像截取',fields:['captureSize','transparentPNG'],aliases:'screenshot snapshot',
        content:div('',option('PNG 分辨率',size('captureSize','PNG 分辨率',captureSizes.map(([id,label])=>[id,id===0?'视口分辨率':label])),'最长边的像素尺寸。'),
          flag('transparentPNG','透明背景','在截取图像中隐藏背景幕和地面。'))},
      {id:'textures',title:'贴图',fields:['textureSize','baseLayerColor'],aliases:'resolution maps glb colour',
        content:div('',option('每块贴图尺寸',size('textureSize','贴图尺寸',textureSizes)),fabric(ctx,draft,change,false))}
    ]},
    {title:'集成',icon:'LockKeyhole',pages:[packagesPage(),web&&companionPage(session,change),mcpPage(ctx.assistant,ctx.wizardHandoff),...integrations.pages]}
  ].map(group=>({...group,pages:group.pages.filter(Boolean)}))
}
