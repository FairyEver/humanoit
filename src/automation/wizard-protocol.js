import {z} from 'zod'
import {commands as controls} from './controls-protocol.js'
import {validAsset} from '../platform/project-file.js'

const session={wizardId:z.uuid()}
const revision=z.int().nonnegative()
const edit={...session,revision}
const receipt=z.strictObject({id:z.uuid(),revision})
const nodeId=z.string().regex(/^(ideation|previews|head|body|hair|clothing|assembly|result|apparel-\d+)$/)
const slot=z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/).refine(key=>!key.startsWith('apparel-proof-')&&!['template','review-sheet','__proto__','prototype','constructor'].includes(key))
const title=z.string().trim().min(1).max(100)
const summary=z.string().max(500)
const agent=z.strictObject({
  id:z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/),name:z.string().min(1).max(80),
  tokens:z.int().nonnegative().nullable(),summary
})
const text=z.string().max(16000)
const imageId=z.uuid()
const mimeType=z.enum(['image/png','image/jpeg','image/webp'])
const apparelId=z.string().regex(/^(clothing|apparel-\d+)$/)
const name=z.string().trim().min(1).max(80)
const findings=z.string().trim().min(1).max(2000)
const verdict=z.enum(['PASS','REWORK','UNVERIFIED'])
const brief={maker:name,layerIds:z.array(z.string().regex(/^[A-Za-z0-9_-]{1,80}$/)).max(64),
  features:z.array(name).max(32),weakest:name.optional()}
const review={role:z.enum(['critic','maker','lead']),reviewer:name,verdict,notes:findings,
  correction:findings.optional(),closes:z.array(revision).optional()}
const crop=z.object({x:z.number(),y:z.number(),width:z.number(),height:z.number()})
const proofMeta=z.object({
  layerId:z.string().optional(),
  angle:z.enum(['front','left']).optional(),cameraKey:z.string().max(1024).optional(),
  roi:crop.optional(),referenceRoi:crop.optional(),routine:z.string().optional(),
  backend:z.string().optional(),times:z.array(z.number()).optional()
})
const apparel=z.object({
  ...brief,maker:name.optional(),layerIds:brief.layerIds.optional(),features:brief.features.optional(),
  motion:z.boolean().optional(),legacyClothing:z.boolean().optional(),since:revision,verdict,draft:z.boolean().optional(),exceptions:z.array(z.string()).optional(),
  proofs:z.array(z.object({kind:z.enum(['detail','light','motion-front','motion-left']),feature:name.optional(),
    imageId,stale:z.boolean().optional(),meta:proofMeta.optional()})),
  reviews:z.array(z.object({...review,revision})),
  defects:z.array(z.object({revision,verdict,notes:text,closedAt:revision.optional()})),
  decisions:z.array(z.object({revision,decision:z.enum(['approved','rejected','draft']),exceptions:z.array(z.string()).optional()}))
})
const event=z.discriminatedUnion('type',[
  z.strictObject({
    type:z.literal('progress'),nodeId,summary:summary.optional(),agents:z.array(agent).max(32).optional(),
    status:z.enum(['working','review','error','done']).optional()
  }),
  z.strictObject({type:z.literal('reply'),nodeId,text,images:z.array(imageId).max(100).optional()}),
  z.strictObject({type:z.literal('output'),nodeId,slot:slot.refine(key=>key!=='fit-preview'),images:z.array(imageId).length(1)}),
  z.strictObject({type:z.literal('add'),title}),
  z.strictObject({type:z.literal('apparelBrief'),nodeId:apparelId,...brief}),
  z.strictObject({type:z.literal('apparelVerdict'),nodeId:apparelId,...review}),
  z.strictObject({type:z.literal('remove'),nodeId}),
  z.strictObject({type:z.literal('restart'),nodeId}),
  z.strictObject({
    type:z.literal('generate'),nodeId:z.enum(['ideation','previews']),
    job:z.enum(['master','body-front','body-back','dressed-front','dressed-back','face','hair']),
    prompt:text.optional(),imageIds:z.array(imageId).max(14).optional()
  }),
  z.strictObject({type:z.literal('scan'),nodeId:z.enum(['body','head'])}),
  z.strictObject({type:z.literal('fitPhotos'),nodeId:z.enum(['body','head'])}),
  z.strictObject({type:z.literal('fitPortrait'),nodeId:z.literal('head'),
    stage:z.enum(['skin','complexion','brows','eyes','lighting','lips']),imageId:imageId.optional()}),
  z.strictObject({type:z.literal('retainHead'),nodeId:z.literal('head'),reason:z.string().trim().min(1).max(500)}),
  z.strictObject({type:z.literal('fitHair'),nodeId:z.literal('hair')})
])

// Strip all browser-only details (storage handles, job objects, etc.) before
// crossing the bridge. Never include the image data in a poll response.
const node=z.object({
  id:nodeId,title,status:z.enum(['locked','ready','working','error','paused','review','approved','done']),
  summary,agents:z.array(agent),outputs:z.record(z.string(),imageId),
  activity:z.enum(['working','queued','inactive']).optional(),reportedAt:z.number().optional(),
  messages:z.array(z.object({
    id:z.string(),role:z.string(),text,images:z.array(imageId),time:z.number()
  })),
  decision:z.literal('rejected').optional(),legacyReview:z.boolean().optional(),
  referenceViews:z.strictObject({front:imageId,side:imageId}).optional(),
  apparel:apparel.optional(),
  nextStep:z.object({label:z.string(),action:z.string()}).optional(),
  portraitStages:z.array(z.string()).optional(),
  surface:z.object({decision:z.enum(['preview','applied','retained']),reason:summary.optional(),
    samples:z.int(),alignmentRmsMm:z.number(),meanMm:z.number().optional(),p90Mm:z.number().optional(),
    addedPoints:z.int(),blinkSteps:z.int(),motionFlags:z.int(),safetyFlags:z.array(z.string())}).optional(),
  job:z.string().optional(),scanId:z.uuid().optional(),scanFile:z.string().refine(validAsset).optional()
})
const snapshot=z.object({
  id:z.uuid(),revision,started:z.boolean(),paused:z.boolean(),tripo:z.boolean(),allowGeneration:z.boolean(),allowHair:z.boolean(),
  nodes:z.record(nodeId,node),images:z.record(imageId,z.object({id:imageId,name:z.string(),mimeType}))
})

export const maxEncoded=16*1024*1024 // 12 MiB binary
const chunk=z.strictObject({
  mimeType,offset:z.int().min(0).max(maxEncoded),
  data:z.string().min(1).max(48*1024).regex(/^[a-zA-Z0-9+/]+={0,2}$/),final:z.boolean()
})
export const commands={
  humanoit_wizard_poll:{
    description:'读取 New Human 工作流程、反馈和图像 ID。在审核期间，使用 since（上次修订）和 waitMs:25000 持续轮询。通过后读取 head.nextStep。先启动或恢复已启用的 Tripo 头部扫描，与体形、发型和服装并行进行。需要来自“复制 LLM 说明”的向导 ID，以及控制权限和拍摄权限。请阅读 humanoit://wizard。',
    inputSchema:z.strictObject({...session,since:revision.optional(),waitMs:z.int().min(0).max(30000).optional()}),
    outputSchema:receipt.extend({state:snapshot.optional()}),readOnly:true
  },
  humanoit_wizard_image:{
    description:'读取所选 New Human 工作流程中的一张私有图像。需要控制权限和拍摄权限。',
    inputSchema:z.strictObject({...session,imageId}),
    outputSchema:z.strictObject({imageId,image:z.strictObject({mimeType,data:z.string().min(1).max(maxEncoded)})}),readOnly:true
  },
  humanoit_wizard_update:{
    description:'写入进度、对话、输出槽位或服装更改，重启分支，为体形或仅照片头部执行 fitPhotos，为正面皮肤的肤色、气色、眉毛、眼睛、光照或嘴唇处理执行 fitPortrait，使用 retainHead 并附带原因拒绝已测量的网格拟合，为自愿启用的本地 SAFE-Hair 研究执行 fitHair，或请求已授权的付费生成或扫描。第十次预览会触发用户审核。在可见时以 status 为 review 和 agents:[] 提交已拟合部件。对于服装和 Clothing，请阅读 humanoit://clothing。使用 apparelBrief 命名图层和特征，立即展示 fit-preview 草稿，为每个服装图层和每个特征（包括最弱的特征）拍摄细节，测试光照和缝合运动。使用 apparelVerdict 将可见缺陷记录为 REWORK，将缺少凭证记录为 UNVERIFIED。必须首先由独立评审员检查，再由制作者和负责人对同一版本给出 PASS。负责人使用 correction 重新检查缺陷，并通过列出其修订号来关闭缺陷。每件服装都通过且美术师批准后再提交 Clothing。只有美术师可以接受带例外的草稿。仅在 Assembly 阶段使用 done。移除返回的工作者。对于依赖项，发送 agents:[] 的进度并附带等待摘要。编辑器会在参考视图旁拍摄正面和左侧。只有美术师可以批准。被拒绝的决定意味着需要根据最新反馈修改并再次请求审核。请使用最新修订。冲突时请轮询。需要控制权限和拍摄权限。扫描还需要项目文件权限。',
    inputSchema:z.strictObject({...edit,event}),outputSchema:receipt
  },
  humanoit_wizard_publish:{
    description:'进行拟合比较时，请在 Body、Head、Hair、Clothing 或具有 referenceViews 的服装子项上使用槽位 "fit-preview" 和 capture:{}。编辑器会将已批准的 Preview 资源与新的正面和左侧拍摄配对，同时保持节点处于进行中状态。在首次预览前使用 apparelBrief 标识每件服装。对于 Head 请使用 face-front 和 face-side，切勿使用原始照片。将独立的三角度头部渲染发布为 "triptych"。其他槽位接受 capture（humanoit_capture 设置）或外部图像分块（最多 49152 个 base64 字符，偏移从 0 开始，以 nextOffset 继续直到 final）。需要控制权限和拍摄权限。',
    inputSchema:z.strictObject({...edit,nodeId,slot,capture:controls.humanoit_capture.inputSchema.optional(),chunk:chunk.optional()})
      .refine(args=>!!args.capture!==!!args.chunk,'请选择 capture 或 chunk 之一。'),
    outputSchema:receipt.extend({nextOffset:z.int().positive().optional()})
  }
}