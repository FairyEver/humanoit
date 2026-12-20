import {z} from 'zod'

const id=z.string().regex(/^[A-Za-z0-9_-]{1,80}$/)
const version=z.uuidv4()
const job=z.uuidv4()
const report=z.strictObject({
  id,version,job:job.optional(),
  status:z.enum(['idle','baking','baked','stale','cancelled','error']),
  progress:z.int().min(0).max(100),applied:z.boolean(),
  backend:z.enum(['cpu','cuda','metal']).optional(),movementMm:z.number().nonnegative().optional(),
  message:z.string().max(180).optional()
})

export const commands={
  humanoit_bake_garment:{
    description:'在当前姿势下为可见缝合图案启动一次本地 NeDO 垂坠烘焙。使用穿搭版本号。一次可撤销提交，不保存文件。使用返回的 id 和 job 轮询 humanoit_garment_bake_status。需要控制权限。',
    inputSchema:z.strictObject({id,version}),outputSchema:report
  },
  humanoit_garment_bake_status:{
    description:'检查本地图案烘焙。重新连接后只需提供 id 即可检查此图层已应用的垂坠效果。自动预览不是正式烘焙。需要控制权限。',
    inputSchema:z.strictObject({id,job:job.optional()}),outputSchema:report,readOnly:true
  },
  humanoit_cancel_garment_bake:{
    description:'停止此助手正在进行的服装烘焙。保留之前已有的垂坠效果。无法取消手动烘焙。需要控制权限。',
    inputSchema:z.strictObject({id,job}),outputSchema:report
  }
}