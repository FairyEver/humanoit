import {z} from 'zod'
import {commands as controls} from './controls-protocol.js'

const capture=controls.humanoit_capture
const layer={
  id:z.string().regex(/^[A-Za-z0-9_-]{1,80}$/),
  version:z.uuidv4(),
  map:z.enum(['strain','contact'])
}
const unit=z.number().min(0).max(1)
const panel=z.strictObject({
  id:z.string().min(1).max(80),vertices:z.int().positive(),
  strainPercent:z.strictObject({min:z.number(),mean:z.number(),max:z.number()}),
  contact:z.strictObject({mean:unit,max:unit,nearFraction:unit})
})

export const commands={
  humanoit_garment_fit_map:{
    description:'在一个可见缝合图案上拍摄应变或身体接近度。使用 humanoit_list_outfit 中的 id 和 version。暂停运动并退出 Pattern。返回所选 PNG，以及每个面板的有符号应变（%）和相对接触度（0–1）。接触度无法测量压力或识别穿插。需要控制权限和视口拍摄权限。',
    inputSchema:capture.inputSchema.extend(layer),
    outputSchema:capture.outputSchema.extend({
      ...layer,baked:z.boolean(),fitStatus:z.string().max(80).optional(),
      legend:z.string().max(500),panels:z.array(panel).min(1).max(64)
    }),
    readOnly:true
  }
}