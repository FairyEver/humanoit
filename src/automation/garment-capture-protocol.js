import {z} from 'zod'

const unit=z.number().min(0).max(1)
const roi=z.strictObject({x:unit,y:unit,width:unit.min(.01),height:unit.min(.01)})
  .refine(r=>r.x+r.width<=1&&r.y+r.height<=1,'请保持整个裁剪区域在画面内。')
// A second full view cannot stand in for inspection of the defining detail.
const detail=r=>!r||r.width<=.5&&r.height<=.5&&r.width<=4*r.height&&r.height<=4*r.width
const angle=z.enum(['front','left','right','back','threeQuarter','current'])
const lighting=z.enum(['current','grazing','sweep'])
const id=z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/)
const version=z.uuidv4(),revision=z.int().nonnegative()
const cameraKey=z.string().min(1).max(1024)
const wizard=z.strictObject({
  wizardId:z.uuid(),revision,nodeId:z.string().regex(/^(clothing|apparel-\d+)$/),
  feature:z.string().trim().min(1).max(80),
  referenceRoi:roi.optional().describe('已批准着装视图的可选独立裁剪区域。默认使用拟合视图的裁剪区域。')
})

export const commands={
  humanoit_capture_garment_detail:{
    description:'在组装后的编辑器中以原生细节分辨率渲染一个穿着的图层。使用 humanoit_list_outfit 中的 id 和 version。暂停运动并停止旋转。选择 area（穿着者侧）或 roi（从同角度完整 1024×1152 humanoit_capture 图像左上角起算的 x、y、width、height 比例）。size 为每块长边。Sweep 会在同一相机下显示当前光照和两个相对侧掠射主光。复用 roi 和 expectedCameraKey 以检测漂移。配合向导使用时，请提供声明的 feature 以及 front 或 left、current 或 sweep。此操作会发布匹配的已批准参考细节，并返回向导 id 和 revision。否则返回 PNG 和相机元数据。需要控制权限和视口拍摄权限。',
    inputSchema:z.strictObject({
      id,version,angle:angle.default('front'),lighting:lighting.default('current'),
      area:z.enum(['shoulder','cuff','wrap','hip']).optional(),side:z.enum(['left','right']).default('left'),
      roi:roi.optional().describe('向导模式下，两个裁剪区域在每个轴上均不得超过 0.5，且宽高比需在 1:4 到 4:1 之间。'),
      size:z.int().min(512).max(2048).default(1024).describe('扫掠模式最大 1024，匹配对最大 1536。'),
      expectedCameraKey:cameraKey.optional(),wizard:wizard.optional()
    }).refine(a=>!!a.area!==!!a.roi,'请选择 area 或 roi。')
      .refine(a=>!a.wizard||['front','left'].includes(a.angle)&&a.lighting!=='grazing','请匹配已批准视图的正面或左侧，并使用 current 或 sweep 光照。')
      .refine(a=>!a.wizard||detail(a.roi)&&detail(a.wizard.referenceRoi),'请为参考和结果都选择细节裁剪区域。')
      .refine(a=>a.size<=(a.lighting==='sweep'?1024:a.wizard?1536:2048),'扫掠模式最大 1024，匹配对最大 1536。'),
    // The MCP server separates the optional image from structured metadata.
    outputSchema:z.strictObject({
      id,revision:revision.optional(),version,angle,lighting,
      roi,cameraKey,width:z.int().positive(),height:z.int().positive(),
      image:z.strictObject({mimeType:z.literal('image/png'),data:z.string().min(1).max(24*1024*1024)}).optional()
    })
  }
}