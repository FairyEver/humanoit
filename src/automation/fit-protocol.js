import {z} from 'zod'
import {validAsset} from '../platform/project-file.js'

const fitId=z.uuidv4()
const axis=z.enum(['y','z','negative'])
const distance=z.number().nonnegative()
const count=z.number().int().nonnegative()
const position=z.array(z.number().min(-100000).max(100000)).length(3)
const keypoint=z.union([
  z.strictObject({index:count.max(54411),position}),
  z.strictObject({name:z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/),position})
])
const gaps=z.strictObject({rmsMm:distance,p95Mm:distance,maxMm:distance,over5mm:count,samples:count})

export const commands={
  humanoit_fit_mesh:{
    description:'拟合项目文件夹中的 OBJ 或 GLB，而不更改角色。需要控制权限和文件访问权限。使用 combined 处理完整角色，body 处理无头扫描。轴和 OBJ 单位默认为 auto。Turn 单位为度。检查 RMS 和以毫米计的无符号间隙。gaps 字段测量拟合结果到扫描的差距。对于合并网格，reverseGaps 会针对拟合结果采样最多 8192 个工作扫描顶点，以标记遗漏表面。使用最新 fitId 调用 humanoit_apply_fit 之前，请检查对齐和四肢。',
    inputSchema:z.strictObject({
      file:z.string().max(255).refine(validAsset).describe('项目文件夹中的 OBJ 或 GLB 文件名。'),
      axis:z.enum(['auto',...axis.options]).optional(),
      units:z.enum(['auto','cm','m','mm']).optional().describe('仅适用于 OBJ。GLB 使用米。'),
      heightCm:z.number().min(30).max(380).optional(),
      turn:z.literal([0,90,180,270]).optional(),
      variant:z.enum(['combined','body']).optional(),
      keypoints:z.array(keypoint).min(1).max(102).optional().describe('使用此扫描“保存点”中的 keypoints 数组，保持相同的配准和零偏移。提供唯一的模板索引或准确的点名称，以及在经过轴、单位、高度和旋转后的 Y 轴向上厘米坐标 [x,y,z]。body 不包含头部关键点。'),
      fitFace:z.boolean().optional().describe('在合并扫描时同时拟合面部。默认为 true。')
    }),
    outputSchema:z.strictObject({
      fitId,axis,units:z.enum(['cm','m','mm']),heightCm:z.number().positive(),faceFitted:z.boolean(),
      initialRmsMm:distance,fittedRmsMm:distance,finalRmsMm:distance,
      keypointCount:count.positive().max(102).optional(),pinRmsMm:distance.optional(),
      gaps,reverseGaps:gaps.extend({samples:count.positive().max(8192)}).optional()
    })
  },
  humanoit_apply_fit:{
    description:'将最新审核过的拟合结果应用到未更改的角色。需要控制权限和文件访问权限。撤销可恢复之前的形状。',
    inputSchema:z.strictObject({fitId}),
    outputSchema:z.strictObject({fitId,applied:z.literal(true),faceFitted:z.boolean()})
  }
}