import {z} from 'zod'

export const maxBytes=32_000_000
const version=z.uuidv4()
const id=z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/)
const region=z.string().min(1).max(80)
const offset=z.int().min(0).max(Math.ceil(maxBytes/3)*4)
export const chunk=z.strictObject({
  offset,data:z.string().min(1).max(49152).regex(/^[A-Za-z0-9+/]+={0,2}$/),final:z.boolean()
})

export const commands={
  humanoit_import_garment:{
    description:'将一个已授权的 .garment.json 或 .zmod 作为可编辑项目图层导入，或按 id 和可选 region（默认 whole）将 .zfab 物理属性应用到缝合图层。不支持路径。使用 humanoit_list_outfit 中的版本号。以最多 49152 字符的连续分块发送 base64 文件字节，从偏移 0 开始并以 nextOffset 继续，直到 final。限制 32 MB。仅最终分块会提交。需要控制权限。可撤销。',
    inputSchema:z.strictObject({
      version,format:z.enum(['garment.json','zmod','zfab']),chunk,id:id.optional(),region:region.optional()
    }).refine(a=>a.format==='zfab'?!!a.id:!a.id&&!a.region,'仅 zfab 需要指定穿着图层 id 和可选面板。'),
    outputSchema:z.strictObject({
      version,nextOffset:offset.optional(),added:id.optional(),id:id.optional(),region:region.optional(),
      omittedJoins:z.int().nonnegative().optional(),skippedParts:z.int().nonnegative().optional()
    })
  }
}