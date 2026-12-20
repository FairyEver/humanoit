import {z} from 'zod'

export const families=['bob','straight','layers','waves','curls','crop','ponytail','bun','braid']
const color=z.string().regex(/^#[a-fA-F0-9]{6}$/)
const mm=z.number().min(-850).max(850)
const title=z.string().min(1).max(64).regex(/^[^\x00-\x1f\x7f]+$/)
export const curlSchema=z.strictObject({
  preset:z.enum(['blowout','hollywood','beach','ringlets','coils']).optional(),
  radius:z.number().min(.1).max(36).optional().describe('半径，单位 mm'),
  pitch:z.number().min(24).max(400).optional().describe('每圈引导线长度（mm）'),
  start:z.number().min(0).max(.94).optional().describe('保持不变的弧长比例'),
  phase:z.number().min(-360).max(360).optional().describe('发梢相位（度）'),
  direction:z.enum(['mirror','reverse','left','right']).optional(),
  flatness:z.number().min(0).max(1).optional(),
  roll:z.number().min(-35).max(45).optional().describe('使发梢向内并向上弯折，单位 mm。负值向外翘。'),
  tip:z.number().min(0).max(2).optional().describe('发梢处的半径倍率'),
  variation:z.number().min(0).max(1).optional(),
  keepLength:z.boolean().optional(),
  groups:z.array(title).min(1).max(128).optional().describe('精确的发束名称，默认为长发束')
})
const row=z.tuple([mm,mm,mm]).refine(([,a,b])=>b>a)
const path=z.strictObject({
  curled:z.boolean().optional().describe('在肩部接触时保留现有弯曲，不增加卷曲。'),
  variation:z.number().min(0).max(1).optional(),
  name:title,points:z.array(z.tuple([mm,mm,mm])).min(2).max(64),
  width:z.number().min(1).max(100),depth:z.number().min(1).max(60),
  weight:z.number().min(.01).max(1000).optional(),rootLength:z.number().min(0).max(120).optional(),
  stagger:z.number().min(0).max(40).optional(),tint:z.number().min(0).max(1).optional(),pin:z.number().min(0).max(1).optional()
})
export const designSchema=z.strictObject({
  curl:curlSchema.optional().describe('贴合后统一的卷曲，包括显式发束。'),
  family:z.enum([...families,'reference']).describe('reference 仅使用提供的发束路径，不生成基础发束。'),name:title.optional(),seed:z.int().min(0).max(4294967295).optional(),
  variation:z.number().min(0).max(1).optional(),
  part:z.number().min(-48).max(48).optional().describe('发缝 X 坐标，单位 mm，正值朝向观察者右侧。'),
  fringe:z.enum(['open','curtain','wispy','blunt']).optional(),
  tuck:z.enum(['none','left','right','both']).optional().describe('正面视图中露出的耳朵。'),
  ends:z.tuple([mm,mm]).optional().describe('左/右发梢高度，单位 mm，负值位于头皮中心下方。'),
  backEnd:mm.optional(),lift:z.number().min(0).max(40).optional(),
  wave:z.number().min(0).max(32).optional(),period:z.number().min(55).max(300).optional(),
  spread:z.number().min(-12).max(40).optional(),forward:z.number().min(-40).max(50).optional(),
  color:color.optional(),rootColor:color.optional(),accent:color.optional(),
  rootLength:z.number().min(0).max(100).optional(),gloss:z.number().min(0).max(100).optional(),
  front:z.array(row).max(32).optional().describe('若干行 [高度, 左侧 X, 右侧 X]，使用相对头皮的毫米坐标。'),
  profile:z.array(row).max(32).optional().describe('若干行 [高度, 后侧 Z, 前侧 Z]，单位 mm，正值朝向鼻子。'),
  cheek:z.number().min(-15).max(18).optional().describe('脸颊高度处脸侧修饰发束的留空，单位 mm。'),
  opening:z.number().min(-15).max(26).optional(),turnIn:z.number().min(-16).max(36).optional(),
  tipFullness:z.number().min(0).max(100).optional(),width:z.number().min(30).max(210).optional(),
  strandDepth:z.number().min(0).max(100).optional(),frizz:z.number().min(0).max(100).optional(),
  locks:z.array(path).max(128).optional().describe('额外的或替换用的命名三维路径，单位 mm。轮廓贴合会保留这些路径。可选的卷曲处理可编辑它们。'),
  omit:z.array(title).max(128).optional()
}).refine(s=>s.family!=='reference'||(s.locks?.length&&!s.omit?.length),{
  message:'参考设计需要显式发束且不能省略任何发束。'
})
