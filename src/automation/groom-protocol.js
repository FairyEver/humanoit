import {z} from 'zod'
import {curlSchema} from '../hair-studio/design/schema.js'

const revision=z.uuidv4()
const id=z.string().min(1).max(96)
const color=z.string().regex(/^#[\da-f]{6}$/i)
const percent=z.number().min(0).max(100)
const shape=z.strictObject({
  length:z.number().min(35).max(160),volume:z.number().min(-30).max(100),
  curl:percent,part:z.number().min(-100).max(100),hold:z.number().min(0).max(98)
}).partial()
const finish=shape.extend({
  width:z.number().min(30).max(210),coverage:z.number().min(0).max(150),
  density:z.int().min(1).max(20000),clump:percent,frizz:percent,gloss:percent,roots:percent,tips:percent,
  strandDetail:z.boolean(),strandDepth:percent,strandChroma:percent,tipFullness:percent,
  rootFade:z.number().min(0).max(24),rootLength:z.number().min(0).max(120),
  rootFeather:z.number().min(1).max(80),rootColor:color
}).partial()
const current=z.strictObject({
  revision,groups:z.array(z.string()).max(128),cut:z.string().max(64),visible:z.boolean(),color:color.nullable(),researchOnly:z.boolean(),
  trim:z.strictObject({mm:z.number(),maxMm:z.int().nonnegative()}).nullable(),
  settings:finish.nullable(),zones:z.strictObject({fringe:shape,sides:shape,back:shape})
})
const mm=z.number().min(-60).max(60)

export const commands={
  humanoit_list_hairstyles:{
    description:'读取当前发型，并列出可编辑修剪、已安装扩展包样式和已授权 Projects/Hairstyles 中的 .hair 文件。需要项目访问权限。编辑时使用 current.revision 作为 expected。',
    inputSchema:z.strictObject({offset:z.int().nonnegative().optional()}),
    outputSchema:z.strictObject({
      current,styles:z.array(z.strictObject({id,name:z.string().max(255),source:z.enum(['preset','package','workspace'])})).max(100),
      nextOffset:z.int().nonnegative().nullable(),workspaceAvailable:z.boolean(),packagesAvailable:z.boolean()
    }),readOnly:true
  },
  humanoit_apply_hairstyle:{
    description:'用列出的样式替换当前发型，并将其绑定到头部。可撤销。选择 none 会移除头发。使用或导出前请检查 researchOnly。需要项目访问权限。',
    inputSchema:z.strictObject({id,expected:revision}),outputSchema:current
  },
  humanoit_curl_hair:{
    description:'在一次可撤销编辑中为现有可见头发（包括自定义路径）添加连贯卷曲。列出发型以获取 current.revision 和 groups。可按名称或区域限定范围。省略 groups 可保护短发束。Pitch 和半径单位为毫米，start 和 flatness 为 0–1。重复调用会叠加。请拍摄两个稳定后的视图。需要项目访问权限。',
    inputSchema:z.strictObject({expected:revision,zone:z.enum(['all','fringe','sides','back']).default('all'),curl:curlSchema}),
    outputSchema:z.strictObject({current,changed:z.int(),limited:z.int()})
  },
  humanoit_groom_hair:{
    description:'在一个撤销步骤中更改已应用的 Hair Studio 滑块或梳理引导线。区域接受 length、volume、curl、part（偏移）和 hold。其他设置为全局设置。根部长度使用毫米。启用 strandDetail 以设置染发和发丝细节。需要项目访问权限。',
    inputSchema:z.strictObject({
      expected:revision,zone:z.enum(['all','fringe','sides','back']).default('all'),
      changes:finish.optional(),
      trimMm:z.int().nonnegative().optional().describe('从原始发梢起的全局修剪量，最大为 current.trim.maxMm。使用 0 恢复。仅适用于已完成的纯发丝样式。'),
      comb:z.strictObject({
        t:z.number().min(0).max(1).describe('笔触中心，从发根（0）到发梢（1）。'),
        deltaMm:z.tuple([mm,mm,mm]).describe('肖像局部移动，X 为横向，Y 为向上，Z 为向前。'),
        side:z.enum(['left','right']).optional().describe('left 选择肖像负 X，right 选择正 X。省略则作用于两侧。')
      }).optional()
    }).refine(({changes,zone,comb,trimMm})=>
      (!!comb||trimMm!==undefined||!!changes&&Object.keys(changes).length>0)&&
      (!comb||comb.deltaMm.some(Boolean))&&(zone==='all'||trimMm===undefined&&(!changes||shape.safeParse(changes).success))),
    outputSchema:current
  }
}

export const settingNames=Object.keys(finish.shape)