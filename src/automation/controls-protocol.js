import {z} from 'zod'
import {animeFields,realisticFields} from '../studio/preview-fields.js'

// Keep the MCP limits and labels in sync with the viewport without bundling
// the render passes into Companion.
const previewSettings=fields=>Object.fromEntries(fields.map(f=>[f.id,
  f.type==='boolean'?z.boolean().describe(f.label+'（默认 '+f.default+'）'):
  z.number().min(f.min).max(f.max).describe(f.label+'（'+f.unit+'，步长 '+f.step+'，默认 '+f.default+'）')
]))
const realistic=previewSettings(realisticFields),anime=previewSettings(animeFields)
const renderStyle=z.enum(['realistic','anime'])
const mode=z.enum(['studio','clay','wire','rig'])
const preview=z.strictObject({
  mode,renderStyle,animeFace:z.boolean(),animeFaceAvailable:z.boolean(),animeFaceActive:z.boolean(),
  settings:z.strictObject({realistic:z.strictObject(realistic),anime:z.strictObject(anime)})
})

const id=z.string().min(1).max(128)
const int=z.number().int().nonnegative()
const text=z.string().max(160)
const change=z.strictObject({id,value:z.number()})
const control=change.extend({
  label:text,group:text,unit:text,min:z.number(),max:z.number(),step:z.number().positive(),readOnly:z.boolean()
})
const optionalValue=z.number().nullable()
const measurement=z.strictObject({
  id,group:text,label:text,unit:text,target:optionalValue,fitted:optionalValue,value:optionalValue,
  min:optionalValue,max:optionalValue,readOnly:z.boolean()
})
const landmark=z.strictObject({id,label:text,x:z.number(),y:z.number(),z:z.number()})
const extremity={area:z.enum(['hands','feet']),side:z.enum(['left','right'])}
const mm=z.number().nonnegative()
const section=mm.nullable()
const digit=z.strictObject({
  id,label:text,segmentsMm:z.array(mm).min(2).max(3),lengthMm:mm,widthMm:section,depthMm:section,
  pipWidthMm:section,midShaftWidthMm:section,pipToShaft:z.number().nonnegative().nullable()
})
const size=z.number().int().min(64).max(2048)
const capture={
  angle:z.enum(['front','threeQuarter','45','left','right','back','top','bottom','triptych','current']),
  focus:z.enum(['full','far','head','eyes','mouth','torso','hips','handPair','hands','legs','feet']),
  side:z.enum(['left','right','both']),width:size,height:size
}
const coordinate=z.number().min(0).max(1)
const faceVertex=int.lt(24049) // Welded head range, checked again against the fitted skin.
const facePoint=z.strictObject({
  x:coordinate.describe('距拍摄图像或分块左边缘的比例。'),
  y:coordinate.describe('距拍摄图像或分块顶边缘的比例。'),
  focus:z.enum(['head','mouth','eyes']).default('head'),
  side:capture.side.default('both'),
  angle:z.enum(['front','threeQuarter','45','left','right']).default('front'),
  width:size.default(1024),height:size.default(1024)
})
export const commands={
  humanoit_get_preview:{
    description:'读取预览模式、已保存的填充、两套调整参数，以及已保存、可用和可见的动漫面部绑定标志。Studio 即完整（Full）。需要控制权限。',
    inputSchema:z.strictObject({}),outputSchema:preview,readOnly:true
  },
  humanoit_set_preview:{
    description:'在完整模式下选择写实或动漫，并在一次可撤销编辑中仅修补所选填充的设置。省略 animeFace 可保留绑定选择。插画头部会隐藏原生面部编辑。请先阅读 humanoit://stylization。需要控制权限。',
    inputSchema:z.strictObject({
      renderStyle,mode:mode.default('studio').describe('默认为完整（Full）。可使用之前的模式恢复诊断视图。'),
      animeFace:z.boolean().optional().describe('使用动漫填充时切换插画头部的开启或关闭。'),
      settings:z.strictObject({...realistic,...anime}).partial().optional().describe('仅限所选填充的字段。面部阴影需要动漫面部绑定。'),
      expected:preview.optional().describe('传入最新的完整 humanoit_get_preview 结果以拒绝过期编辑。')
    }),outputSchema:preview
  },
  humanoit_list_controls:{
    description:'按 ID、标签或分组搜索滑块和颜色通道。查询 iris 可获取两侧当前眼部材质，baseColor 获取皮肤，lipColor 或 browColor 获取面部色素。返回数值、范围和单位。精确读取时请传入 ids。需要控制权限。',
    inputSchema:z.strictObject({
      query:z.string().max(100).optional(),ids:z.array(id).min(1).max(128).optional(),
      offset:int.default(0),limit:int.min(1).max(128).default(50)
    }),
    outputSchema:z.strictObject({total:int,offset:int,controls:z.array(control).max(128)}),readOnly:true
  },
  humanoit_set_controls:{
    description:'将角色滑块作为一次可撤销编辑一起应用。使用 humanoit_list_controls 返回的 ID 和单位。传入最新读取的 expected 以拒绝过期批次。身体测量值会设置固定点。雕刻编辑会启用雕刻。手部和足部表面编辑会在对应侧启用细节。颜色通道使用完整 sRGB 字节值（0–255）。颜色编辑会选择 Studio 着色并保留当前眼部材质。使用 innerMix、lipTint 和 lipLowerMix 控制色素强度。需要控制权限。',
    inputSchema:z.strictObject({changes:z.array(change.extend({expected:z.number().optional()})).min(1).max(128)}),
    outputSchema:z.strictObject({applied:z.array(change).max(128)})
  },
  humanoit_smooth_face:{
    description:'平滑局部面部皮肤或恢复之前的笔刷效果。一次可撤销编辑。需要控制权限。请提供焊接顶点，或 humanoit_capture 图像中裸露皮肤上的点（还需拍摄权限）。请匹配 head、mouth 或 eyes 焦点、朝向和图像尺寸。三联图请使用一个分块及其角度。先预览以在不编辑的情况下检查位置和位移。',
    inputSchema:z.strictObject({
      vertex:faceVertex.optional().describe('可编辑面部顶点 ID，例如来自预览。'),
      point:facePoint.optional(),
      expectedVertex:faceVertex.optional().describe('对点编辑，如果拾取结果与该预览顶点不同则拒绝编辑。'),
      radiusMm:z.number().min(2).max(40).default(12),strength:z.number().min(1).max(100).default(40),
      mirror:z.boolean().default(false),passes:z.number().int().min(1).max(32).default(1),
      mode:z.enum(['smooth','restore']).default('smooth'),preview:z.boolean().default(false)
    }).refine(({vertex,point,expectedVertex})=>point?vertex===undefined:vertex!==undefined&&expectedVertex===undefined,
      '只能提供一个顶点或一个点。只有点接受 expectedVertex。'),
    outputSchema:z.strictObject({
      vertex:faceVertex,count:int.describe('所有轮次中移动的不同顶点数量。'),
      peakMm:z.number().nonnegative().describe('所有轮次中的最大位移，单位为毫米。'),
      applied:z.boolean()
    })
  },
  humanoit_measurements:{
    description:'读取当前测量 CSV 值，以及摆姿模型空间中的命名地标（毫米，Y 轴向上）。需要控制权限。',
    inputSchema:z.strictObject({}),
    outputSchema:z.strictObject({
      measurements:z.array(measurement).max(512),landmarks:z.array(landmark).max(1024),
      space:z.literal('posed'),unit:z.literal('mm'),up:z.literal('Y')
    }),readOnly:true
  },
  humanoit_measure_extremity:{
    description:'读取一只 MetaHuman 手或足在静止姿势下的数据（毫米）。长度沿手指或脚趾链计算。宽度和深度取远端节段中点。PIP 到指干的比值为无量纲。缺失的部分和不适用的比值为 null。使用 humanoit_list_controls 查看滑块单位和锁定状态。需要控制权限。',
    inputSchema:z.strictObject(extremity),
    outputSchema:z.strictObject({
      ...extremity,space:z.literal('rest'),unit:z.literal('mm'),
      overall:z.array(z.strictObject({id,label:text,mm:section,controlId:id.nullable()})).min(3).max(4),
      digits:z.array(digit).length(5)
    }),readOnly:true
  },
  humanoit_check_garment_motion:{
    description:'检查当前 Body 动态程序中可见的缝合服装。请先打开 Body 或 Clothing 并停止播放。返回三个解码姿势、求解器和固定点数量。配合向导使用时，会先发布正面再发布左侧作为审核依据，并可通过 wizard_image 读取生成的图像。需要控制权限和视口拍摄权限。',
    inputSchema:z.strictObject({
      version:z.uuidv4(),angle:z.enum(['front','left','right','back','threeQuarter']).default('front'),
      wizard:z.strictObject({wizardId:z.uuid(),revision:z.int().nonnegative(),nodeId:z.string().regex(/^(clothing|apparel-\d+)$/)}).optional()
    }).refine(a=>!a.wizard||['front','left'].includes(a.angle),'向导运动证据仅支持 front 或 left。'),
    outputSchema:z.strictObject({
      id:z.uuid().optional(),revision:z.int().nonnegative().optional(),
      version:z.uuidv4(),routine:z.string(),backend:z.enum(['metal','cpu','cuda']),cached:z.boolean(),
      times:z.array(z.number()).length(3),angle:z.string(),
      layers:z.array(z.strictObject({id,edges:int,pinnedEdges:int,pointPins:int})),
      image:z.strictObject({mimeType:z.literal('image/png'),data:z.string().max(24*1024*1024)}).optional()
    })
  },
  humanoit_capture:{
    description:'按请求的角度、焦点和尺寸渲染 PNG，然后恢复编辑器视图。角度 triptych 会在同一张图像中输出正面、四分之三侧和左侧（可尝试 1536x512）。使用 handPair 获取双手。角度 current 会跳过自动取景，忽略 focus 和 side，并使用请求的宽高比。请暂停播放和旋转。对比多次拍摄的 cameraKey 以检测相机漂移。需要控制权限和视口拍摄权限。',
    inputSchema:z.strictObject({
      angle:capture.angle.default('front'),focus:capture.focus.default('full'),side:capture.side.default('both'),
      width:size.default(1024),height:size.default(1024)
    }),
    outputSchema:z.strictObject({...capture,cameraKey:z.string().max(1024).optional(),image:z.strictObject({mimeType:z.literal('image/png'),data:z.string().max(24*1024*1024)})}),
    readOnly:true
  }
}