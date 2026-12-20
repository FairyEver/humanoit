import {z} from 'zod'
import {shaderOptions} from '../clothing/shader-settings.js'

export const shader=z.enum(shaderOptions.map(([id])=>id))

const id=z.string().regex(/^[A-Za-z0-9_-]{1,80}$/)
const version=z.uuidv4()
const region=z.string().min(1).max(80)
const color=z.string().regex(/^#[0-9a-f]{6}$/i)
const value=z.union([z.number(),z.boolean(),color])
const change=z.strictObject({group:z.enum(['fit','material','physical']),key:id,value})
const control=change.extend({min:z.number().optional(),max:z.number().optional(),unit:z.string().max(16).optional()})
const baseCoverage=z.enum(['none','top','bottom','both'])
const layer=z.strictObject({
  id,type:id,visible:z.boolean(),color,regions:z.array(region).max(256),
  preset:id.optional(),fitStatus:z.string().max(80).optional(),baseCoverage:baseCoverage.optional()
})
const studioBase=z.strictObject({top:z.boolean(),bottom:z.boolean()})
const outfit=z.strictObject({version,clothing:z.boolean(),studioBase,layers:z.array(layer).max(32)})
const details=z.strictObject({id,region,shader:shader.optional(),controls:z.array(control).max(256)})
const preset=z.strictObject({id,type:id,name:z.string().max(80)})
const kind=z.enum(['shirt','skirt','dress','custom'])
const unit=z.number().min(0).max(1)
const mm=z.number().min(-50000).max(50000)
const point=z.strictObject({x:mm,y:mm})
const corner=point.extend({
  cx:mm.optional(),cy:mm.optional(),pin:z.boolean().optional(),
  elastic:z.strictObject({enabled:z.boolean(),ratio:z.number().min(.1).max(2).optional(),strength:unit.optional()}).optional()
})
const offset=z.number().min(-5000).max(5000).optional()
const spacing=z.number().min(5).max(100).optional()
const panel=z.strictObject({
  id:region,spacing,name:z.string().max(96).optional(),placement:z.enum(['front','back']).optional(),
  points:z.array(corner).min(3).max(256),grain:z.number().min(-360).max(360).optional(),
  offsetX:offset,offsetY:offset,offsetZ:offset,rotation:offset,layout:point.optional()
})
const span=z.strictObject({panel:region,edge:z.number().int().min(0).max(255),start:unit.optional(),end:unit.optional()})
const ease=z.strictObject({
  side:z.enum(['a','b']).describe('汇聚到另一面板的较长跨度。缝合前请在 3D 中对齐边缘。'),
  count:z.int().min(1).max(64).describe('沿接缝的褶皱数量。每道褶皱至少需要四个粒子步长。'),
  reach:z.number().min(5).max(500).describe('伸入面板的距离，单位为毫米，至少两个粒子步长。'),
  profile:z.enum(['soft','pleat']).optional().describe('圆润抽褶（默认）或压褶回折。与裙片刀褶不兼容。'),
  press:z.number().min(0).max(100).optional().describe('NeDO 折痕强度百分比。默认值为零。')
})
const seam=z.strictObject({a:span,b:span,strength:unit.optional(),tear:z.number().min(1).max(10).optional(),ease:ease.optional()})
const pleats=z.strictObject({
  count:z.number().int().min(8).max(32).multipleOf(2),depth:z.number().min(3).max(45),
  press:z.number().min(0).max(100),stitch:z.number().min(0).max(250),hem:z.number().min(0).max(60)
})
const endpoint=point.extend({panel:region})
const tack=z.strictObject({
  a:endpoint,b:endpoint,
  length:z.number().min(1).max(500).optional().describe('静止长度，单位为毫米。默认 3。'),
  strength:unit.optional().describe('弹簧强度。默认 1。设为 0 可释放。')
})
const pattern=z.strictObject({
  kind,panels:z.array(panel).min(1).max(64),spacing,
  seams:z.array(seam).max(1024).optional(),pins:z.array(endpoint).max(4096).optional(),
  tacks:z.array(tack).max(512).optional().describe('在草稿毫米坐标中连接面板上或面板内的两个布料点。请在 3D 中将图层靠近放置。边缘和褶裥标记会吸附到网格采样点。'),
  block:z.literal('knife').optional(),pleats:pleats.optional()
})
const count=z.number().nonnegative()
const load=z.strictObject({lattice:count,edges:count,stitches:count,pins:count,work:count})
const meshBudget=load.extend({
  limits:load.extend({vertices:count}),sharedRows:count.optional(),
  panels:z.array(load.extend({id:region,spacing:z.number(),vertices:count.optional()})).max(64)
})
const fabric=z.enum(['wool','woven','jersey','denim','satin','velvet','leather','lace','rib','hosiery','silk'])
const dye=z.strictObject({region,fabric:fabric.optional(),color:color.optional()})
const garmentName=z.string().trim().min(1).max(80)

export const commands={
  humanoit_read_pattern:{
    description:'按 kind 读取原生缝纫纸样，或按 id 读取现有项目图层。只能使用其中之一。返回制图坐标、接缝、固定点、服装钉扣、meshBudget 估算和面料选择，不包含贴图数据。需要控制权限，对于现有图层还需项目文件访问权限。',
    inputSchema:z.strictObject({kind:kind.optional(),id:id.optional()}),
    outputSchema:z.strictObject({version,id:id.optional(),name:garmentName,pattern,meshBudget,baseCoverage,
      fabrics:z.array(fabric),regions:z.array(z.strictObject({region,fabric,color})).max(65)}),readOnly:true
  },
  humanoit_set_pattern:{
    description:'根据 kind 或完整纸样创建可编辑的缝合图层，或按 id 在一次可撤销编辑中更新图层。从 humanoit_read_pattern 获取版本号和起始纸样。以毫米为单位、Y 轴向下制图。使用 tacks 连接布料点，使用 pins 支撑身体。可选的 panel.spacing 会覆盖 pattern.spacing（5–100 mm）。使用 refine 配合面板 ID、目标间距和可选 maxVertices，在预算内调整密度。读取 meshBudget 查看实际达到的间距。更密的接缝优先。刀褶共享行。预览会返回面板顶点数和 meshBudget。出边拥有固定点、松紧和二次控制。接缝边索引从 0 开始，跨度方向为 0–1。whole 面料会在区域覆盖前重置物理设置和整理参数。baseCoverage 在可见时替换 Studio 连体衣的相应部分。新图层默认为 none。预览会验证网格而不编辑。需要控制权限，提供 id 时还需项目文件访问权限。',
    inputSchema:z.strictObject({version,id:id.optional(),kind:kind.optional(),name:garmentName.optional(),
      pattern:pattern.optional(),fabric:fabric.optional(),color:color.optional(),regions:z.array(dye).max(65).optional(),
      refine:z.strictObject({panels:z.array(region).min(1).max(64),spacing:z.number().min(5).max(100),
        maxVertices:z.int().min(3).max(16000).optional()}).optional(),
      baseCoverage:baseCoverage.optional(),preview:z.boolean().default(false)}),
    outputSchema:z.strictObject({version,id:id.optional(),applied:z.boolean(),vertices:z.number().int(),triangles:z.number().int(),meshBudget})
  },
  humanoit_list_outfit:{
    description:'列出内置服装库预设和当前图层，最外层在前。studioBase 显示绘制的 Studio 连体衣哪些部分仍处于启用状态。缝合图层会报告 baseCoverage。传入穿着图层 id 和区域可获取贴合与材质控件。缝合纸样还会显示每个面板的物理设置。NeDO 将经向、纬向和剪切平均为单一各向同性刚度。每个焊接接缝粒子使用按纸样顺序最早加入的面板。返回服装编辑所需的版本号。需要控制权限。',
    inputSchema:z.strictObject({id:id.optional(),region:region.optional()}),
    outputSchema:outfit.extend({presets:z.array(preset).max(256),details:details.optional()}),readOnly:true
  },
  humanoit_wear_garment:{
    description:'将一个内置预设作为新图层添加到穿搭。冲突的替代项可能会被隐藏。需要控制权限。可撤销。',
    inputSchema:z.strictObject({version,preset:id}),
    outputSchema:outfit.extend({added:id})
  },
  humanoit_adjust_garment:{
    description:'在一次可撤销编辑中调整穿着的图层。使用 humanoit_list_outfit 中的控件。可选的 shader 会在更改前重置光学外观。请先用 humanoit_inspect_garment_material 检查覆盖项。whole 材质和物理更改会应用到所有区域。对于缝合纸样，先设置面料再进行物理覆盖，然后重新烘焙并检查垂坠效果。对整层缝合图层，baseCoverage 会在可见时替换 Studio 连体衣的部分区域。请从各个角度检查开口。设置 visible 以隐藏或显示，或设置 index 重新排序（0 为最外层）。需要控制权限。',
    inputSchema:z.strictObject({version,id,region:region.default('whole'),shader:shader.optional(),changes:z.array(change).max(64).default([]),
      baseCoverage:baseCoverage.optional(),visible:z.boolean().optional(),index:z.number().int().min(0).max(31).optional()}),
    outputSchema:outfit.extend({details})
  },
  humanoit_remove_garment:{
    description:'按实例 id 从当前项目中移除一个已授权的穿着图层。不会删除库项目。可撤销。需要控制权限。',
    inputSchema:z.strictObject({version,id}),outputSchema:outfit
  }
}