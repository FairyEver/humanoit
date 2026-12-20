import {z} from 'zod'

const id=z.string().regex(/^[A-Za-z0-9_-]{1,80}$/)
const panel=z.string().min(1).max(80)
const count=z.int().nonnegative()

export const commands={
  humanoit_inspect_sewing:{
    description:'检查现有项目纸样的结构。返回以毫米计的有向接缝长度、A/B 比例、受支撑组件、 authored 固定点、焊接固定点数量以及未连接面板。连接包括活动钉扣。烘焙前请检查隔离的饰边和完全固定的面板。需要控制权限和项目文件访问权限。',
    inputSchema:z.strictObject({id}),
    outputSchema:z.strictObject({
      version:z.uuidv4(),id,particles:count,pinnedParticles:count,
      seams:z.array(z.strictObject({
        index:count,a:panel,b:panel,aMm:z.number(),bMm:z.number(),ratioAtoB:z.number().nullable(),
        differenceMm:z.number(),plannedSamples:count.describe('焊接前的成对采样数，包括两端。'),
        samples:count.describe('此跨度焊接的不同顶点对数量。禁用的跨度贡献为零。'),
        active:z.boolean(),gathered:z.enum(['a','b']).optional()
      })).max(1024),
      panels:z.array(z.strictObject({
        id:panel,vertices:count,pinEdges:z.array(count).max(256),pointPins:count,
        pinnedVertices:count,fullyPinned:z.boolean(),joinedTo:z.array(panel).max(63)
      })).max(64),
      components:z.array(z.strictObject({panels:z.array(panel).max(64),pinnedParticles:count})).max(64),
      isolatedPanels:z.array(panel).max(64),unsupportedPanels:z.array(panel).max(64)
    }),readOnly:true
  }
}