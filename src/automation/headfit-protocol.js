import {z} from 'zod'
import {validAsset} from '../platform/project-file.js'

const turn=z.literal([0,90,180,270])
const pixel=z.int().min(0).max(899)
const count=z.int().nonnegative()
const mm=z.number().nonnegative()
const region=z.strictObject({
  n:count,mean:mm,p90:mm,withinMm:z.strictObject({'0.5':count,'1':count,'2':count})
})
const validation=z.record(z.string(),region)
const regression=z.strictObject({region:z.string(),metric:z.enum(['mean','p90']),increaseMm:mm,n:count})
const pose=z.strictObject({
  expression:z.union([z.string(),z.record(z.string(),z.number())]),
  measured:count,degenerate:count,low:count,reversed:count,min:z.number(),vertices:z.array(count).length(3)
})
const motion=z.strictObject({
  channel:z.literal('blink'),threshold:mm,steps:z.literal(101),extraPoses:count.min(16),
  flaggedSteps:count,worst:pose,flags:z.array(pose)
})
const stage={accepted:z.boolean(),reason:z.string()}
const fitId=z.uuidv4(),overviewId=z.uuidv4()
export const commands={
  humanoit_head_overview:{
    description:'将项目中的独立头部 GLB 或 OBJ 渲染为 900 × 900 的面部精调地标图像。使用另一个 turn 重复操作直到为正面。包含 wizardId 可将此概览发布到 Head 并跟踪其测量拟合。需要控制权限、项目文件权限和拍摄权限。',
    inputSchema:z.strictObject({file:z.string().max(255).refine(validAsset),turn:turn.default(0),wizardId:z.uuid().optional()}),
    outputSchema:z.strictObject({
      overviewId,turn,labels:z.array(z.string()).length(7),
      image:z.strictObject({mimeType:z.literal('image/png'),data:z.string().min(1).max(8*1024*1024)})
    })
  },
  humanoit_fit_head:{
    description:'预览可编辑的头部更改。guardMotion 会尝试受控的眼部回滚，refine 会添加最多 64 个安全的精调点。两者默认关闭。每个候选都会在 101 个眨眼步骤和 16 个其他姿势中检查。fitId 为 null 表示没有安全更改。请提供最新头部概览中的七组 [x,y] 像素对，原点在左上角。从屏幕左到右标记四个眼角，以及鼻尖、鼻底和下巴前缘。按区域比较以毫米计的保留表面距离，包括回退。除非有意更改下颌和牙齿，否则请保持 fitBite 关闭。需要控制权限和项目文件权限。',
    inputSchema:z.strictObject({
      overviewId,marks:z.array(z.tuple([pixel,pixel])).length(7),fitBite:z.boolean().default(false),
      guardMotion:z.boolean().default(false),refine:z.boolean().default(false)
    }),
    outputSchema:z.strictObject({
      fitId:fitId.nullable(),alignmentRmsMm:mm,initial:validation,sliders:validation,final:validation,
      guardMotion:z.strictObject({...stage,initialFlags:count,restored:z.record(z.string(),z.number())}).nullable(),
      refinement:z.strictObject({...stage,added:count.max(64),peakMm:mm.optional(),protectedMm:mm.optional()}).nullable(),
      addedPoints:count.max(64),motion,safetyFlags:z.array(z.string()),
      samples:count,excludedSamples:count,normalWarnings:count,regressions:z.array(regression),
      limits:z.array(z.string()),controls:count,stop:z.string()
    })
  },
  humanoit_apply_head_fit:{
    description:'将最新审核过的独立头部预览应用到未更改的角色。撤销可恢复之前的形状。需要控制权限和项目文件权限。',
    inputSchema:z.strictObject({fitId}),outputSchema:z.strictObject({fitId,applied:z.literal(true)})
  }
}