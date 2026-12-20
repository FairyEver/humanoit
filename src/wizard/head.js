// Head has its own order even while Body, Hair and Clothing are independent.
// Both the live graph and the MCP poll use the same decision about what is next.
export const faceViews=['triptych','eyes','lips']
// Previously a Head render with three angles was stored under "comparison".
// Keep that evidence on resume, but never present it as a matched sheet.
const missingViews=node=>faceViews.filter(slot=>!node.outputs[slot]&&!(slot==='triptych'&&node.outputs.comparison))
const compare='进行对比时，调用 humanoit_wizard_publish，并传入 nodeId "head"、slot "fit-preview"、capture:{}。编辑器会将已批准的 face-front 和 face-side 与贴合后的正面和左侧轮廓配对。原始照片仅用于细节检查。'

export function headStep(state){
  const head=state.nodes.head
  if(!head||state.paused||!['ready','working','error'].includes(head.status))return
  if(head.job)return {label:head.job==='scan'?'Tripo 扫描模型':head.job==='fitPortrait'?'人像贴合':'照片贴合',
    action:'持续轮询直到头部任务结束。任务运行期间切勿提交第二个任务。'}
  if(state.tripo&&!head.scanFile)return {label:head.status==='error'?'继续 Tripo 扫描模型':'先进行 Tripo 扫描模型',
    action:'对 head 使用 scan，并沿用已批准的视图。此操作会复用已保存的任务。如果你已有私有头部网格，请改用 humanoit_head_overview，并传入 wizardId 与该文件。切勿通过重启节点来重试下载。'}
  if(head.scanFile&&!head.surface)return {label:'贴合 3D 表面',
    action:'使用 humanoit_head_overview，并传入 wizardId 和 head.scanFile。标记七个特征点，然后运行 humanoit_fit_head，传入 guardMotion 和 refine。在做出决定前保持编辑器不变。'}
  if(head.surface?.decision==='preview'&&head.surface.safetyFlags?.length)return {label:'检查被标记的贴合结果',
    action:'测得的候选结果未通过安全检查。检查 '+head.surface.safetyFlags.join(', ')+'。使用同一扫描重新核对七个标记，或使用 retainHead 并附上测量原因。不要应用不安全的贴合结果。'}
  if(head.surface?.decision==='preview')return {label:'审核表面贴合结果',
    action:'审核留出距离、回归与动态表现。通过 humanoit_apply_head_fit 应用安全的改进，或使用 retainHead 并说明保留原模型的具体原因。从同一文件刷新已过期的预览。'}
  const missing=missingViews(head)
  if(missing.length)return {label:'眼睛、嘴唇与皮肤',
    action:'使用 fitPortrait 处理外观，并检查眼睛、嘴唇、皮肤、光照与颈部。在以下槽位发布辅助头部截图：'+missing.join(', ')+'。'+compare}
  return {label:'检查相似度与动态',
    action:compare+' 检查表情与颈部衔接。请求审核以生成新的审核表。'}
}

export function checkHeadEvidence(node,tripo){
  if(!tripo&&!node.scanFile)return
  if(!node.scanFile)throw Error('已启用 Tripo。请先完成或恢复头部扫描模型。使用已批准的预览图，不要重启。')
  if(!['applied','retained'].includes(node.surface?.decision))
    throw Error('请先审核 3D 表面。使用 humanoit_head_overview 并传入 wizardId，然后调用 humanoit_fit_head 并应用已审核的贴合结果，或通过 retainHead 说明原模型更好的原因。')
  const missing=missingViews(node)
  if(missing.length)throw Error('请先在以下槽位发布已贴合的头部视图：'+missing.join(', ')+'。')
}

export function checkHeadOrder(state,event){
  const head=state.nodes.head
  if(event.nodeId!=='head')return
  if(event.type==='scan'){
    if(head.scanFile)throw Error('头部扫描模型已可用。请复用 head.scanFile，并配合 humanoit_head_overview 和 wizardId。')
    return
  }
  if(!state.tripo&&!head.scanFile)return
  if(!head.scanFile)throw Error('请先启动 Tripo 头部扫描模型。发送针对 head 的 scan，然后轮询获取 head.scanFile。')
  if(event.type==='fitPhotos')throw Error('请使用 humanoit_head_overview 和 humanoit_fit_head 贴合 3D 头部。在表面审核后使用 fitPortrait 处理外观。')
  if(event.type==='fitPortrait'&&!['applied','retained'].includes(head.surface?.decision))
    throw Error('在贴合人像细节前，请先审核 3D 头部贴合结果。')
}
