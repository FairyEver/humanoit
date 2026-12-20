import {z} from 'zod'
import {shaderOptions,materialFields} from '../clothing/shader-settings.js'
import {chunk} from './garment-import-protocol.js'
import {shader} from './outfit-protocol.js'

const version=z.uuidv4()
const id=z.string().regex(/^[A-Za-z0-9_-]{1,80}$/)
const region=z.string().min(1).max(80)
const target={version,id,region:region.default('whole')}
const textures=shaderOptions.flatMap(([name])=>materialFields(name,2)).filter(f=>f.type==='texture')
const key=z.enum([...new Set(textures.map(f=>f.key))])
const tile=z.enum(['colorMap','normalMap','roughnessMap','occlusionMap'])
const repeat=z.number().positive()
const map=z.strictObject({
  key:z.union([key,z.enum(['swatch','textile'])]),editable:z.boolean(),
  source:z.enum(['project','package','procedural','none']),
  status:z.enum(['active','loading','failed','fallback','inactive','unobserved','empty']),
  colorSpace:z.enum(['sRGB','linear']),repeatMm:repeat.optional(),
  scaleControl:z.enum(['mapScale','weaveTiling','detailTiling','emissionTiling','rimNoiseTiling']).optional(),
  repeatVMm:repeat.optional(),
  channels:z.array(z.enum(['color','normal','roughness','occlusion'])).max(3).optional(),
  width:z.int().positive().optional(),height:z.int().positive().optional()
})
const details=z.strictObject({
  region,fabric:id,shader,liveShader:shader.optional(),diagnostic:z.boolean().optional(),
  mapScale:repeat,repeatMm:repeat,rotation:z.number(),yarnPitchMm:repeat.optional(),panelGrain:z.number().optional(),
  maps:z.array(map).max(32)
})
const receipt=z.strictObject({version,id,region,keys:z.array(key).max(4),repeatMm:repeat})
export const commands={
  humanoit_inspect_garment_material:{
    description:'按 id 检查一个穿着的图层，可选指定一个区域。报告物理面料、光学着色器、面板纹理方向和 UV 旋转角度、每米重复次数 mapScale、平铺尺寸以及真实着色器绑定。Active 表示已加载到可见材质上。Unobserved 包括没有独立网格的整层默认值。不包含图像数据。需要控制权限。',
    inputSchema:z.strictObject({id,region:region.optional()}),
    outputSchema:z.strictObject({version,id,shaders:z.array(shader).max(64),regions:z.array(details).max(256)}),
    readOnly:true
  },
  humanoit_set_garment_map:{
    description:'设置或替换一个可编辑项目贴图，或传入 clear:true 移除其覆盖。使用 humanoit_inspect_garment_material 中的 version 和 key。whole 会编辑所有兼容区域。上传已授权的 PNG、JPEG 或 WebP，每边最大 512 px，编码字符数最多 150 万。不支持路径或 URL 前缀。从偏移 0 开始以最多 49152 字符的连续 base64 分块发送，然后使用 nextOffset。仅最终分块提交。法线为 OpenGL +Y，粗糙度或暴露度为白色。需要控制权限。可撤销。',
    inputSchema:z.strictObject({...target,key,chunk:chunk.optional(),clear:z.literal(true).optional()})
      .refine(a=>!!a.chunk!==!!a.clear,'请提供 chunk 或 clear。'),
    outputSchema:receipt.partial({id:true,region:true,keys:true,repeatMm:true}).extend({nextOffset:z.int().positive().optional()})
  },
  humanoit_create_garment_maps:{
    description:'在穿着的项目中本地生成周期性 256px PNG。默认生成已注册的 OpenGL +Y 法线、粗糙度和局部遮蔽贴图。可选 colorMap 会与染色相乘。repeatMm 表示一个完整平铺周期，并会更改所有使用它的贴图的 mapScale。whole 会应用到所有区域。使用 replace:true 覆盖已有通道。需要控制权限。可撤销。',
    inputSchema:z.strictObject({...target,weave:z.enum(['plain','twill','rib']),repeatMm:z.number().min(12.5).max(10000),
      keys:z.array(tile).min(1).max(4).refine(a=>new Set(a).size===a.length).default(['normalMap','roughnessMap','occlusionMap']),
      replace:z.boolean().default(false)}),
    outputSchema:receipt
  }
}