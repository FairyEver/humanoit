import {z} from 'zod'
import {designSchema} from '../hair-studio/design/schema.js'

const token=z.uuidv4()
const groups=z.array(z.string().max(64)).max(128)
const delta=z.number().nullable()
const report=z.strictObject({meanMm:z.number().nullable(),uncovered:z.int(),rows:z.array(z.tuple([z.number(),delta,delta]))})
const fit=z.strictObject({before:report,after:report})
const applied=z.strictObject({revision:token,groups,researchOnly:z.boolean(),visible:z.boolean()})
const limit=(min,max)=>z.number().min(min).max(max)
const xyz=z.tuple([z.number(),z.number(),z.number()])
export const commands={
  humanoit_measure_hair_guides:{
    description:'检查命名且已稳定的发束中心，坐标以头皮为参照的 XYZ 毫米表示，从发根到发梢。峰值和发梢位移包含绑定、编辑以及与源引导线的接触。请检查两个渲染视图。需要项目访问权限。',
    inputSchema:z.strictObject({groups:groups.min(1).optional()}),
    outputSchema:z.strictObject({locks:z.array(z.strictObject({
      name:z.string(),points:z.array(xyz),tipDelta:xyz,peakMm:z.number(),station:z.int()
    }))}),readOnly:true
  },
  humanoit_design_hair:{
    description:'根据设计方案提出新的可编辑发型修剪方案，不会编辑项目。请先阅读 humanoit://hair。使用已批准肖像中以头皮为参照的毫米值。对于 reference-hair.py 生成的照片路径，搭配显式发束使用 family reference。在稳定前返回一次性提案、发束名称和预估有符号边缘误差。没有行表示未测量。稳定后请检查两侧的两条边缘是否存在额外弯折。使用 cheek 检查面部净空。需要项目访问权限。',
    inputSchema:z.strictObject({design:designSchema}),
    outputSchema:z.strictObject({proposal:token,groups,front:fit,profile:fit,warnings:z.array(z.string()),curls:z.strictObject({changed:z.int(),limited:z.int()}),researchOnly:z.literal(true)}),readOnly:true
  },
  humanoit_apply_hair_design:{
    description:'使用上一个提案替换当前发型，并保留头饰。请先创建检查点。仅限研究用发束条款。可撤销。稳定后请拍摄两个视图。需要项目访问权限。',
    inputSchema:z.strictObject({proposal:token}),outputSchema:applied
  },
  humanoit_fit_hair_groups:{
    description:'使用 apply 或 fit 返回的 revision，在一次编辑中重塑已应用的发束。可指定准确的组名，省略 groups 则应用于全部。width、lower、depth 和 crests 为百分比。其他调整项单位为毫米。正的 drop 会延长发梢。需要项目访问权限。',
    inputSchema:z.strictObject({revision:token,groups:groups.optional(),adjust:z.strictObject({
      width:limit(-35,55),lower:limit(-45,65),depth:limit(-35,60),crests:limit(-45,55),
      crown:limit(-30,45),front:limit(-25,35),drop:limit(-80,160),forward:limit(-100,100),part:limit(-18,25)
    }).partial()}),outputSchema:applied
  }
}