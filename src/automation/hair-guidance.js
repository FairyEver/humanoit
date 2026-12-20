// Shared by the New Human handoff and live workflow hints.
export const hairBrief='阅读 humanoit://hair 并仅使用已提供的工具。在 New Human 中，检查 nodes.hair.nextStep，并分别测量已批准的 hair-front 和 hair-side。否则使用提供的肖像并标注推断视图。尽可能保留正确的基础发型。对于照片相似度，请遵循 humanoit://hair 中的“Reconstruct a reference hairstyle”。在已校准的视图上使用本地 reference-hair.py，检查遮罩，并分别描摹缺失的刘海、鬓角和肩部转折。使用得到的发束提出 family reference。使用 humanoit_measure_hair_guides 检查已应用路径，并在添加卷曲前比较两个渲染视图。对于缺失路径，使用 humanoit_design_hair 提出可编辑修剪方案。在 humanoit_apply_hair_design 前检查项目、素材条款和当前反馈。使用 humanoit_fit_hair_groups 进行针对性修正。如需为现有或显式发束添加连贯卷曲，先使用 humanoit_list_hairstyles，再以 current.revision 为 expected 调用 humanoit_curl_hair。与肩部接触后检查两端。本地可用 GroomLab 时使用 --curl-probe。检查稳定后的结果，在 New Human 中使用 fit-preview。从太阳穴到下颌描摹外侧边缘和朝向面部的边缘。即使平均宽度误差很低，也要标记额外凹陷或同步弯折。使用本地模型时，对原始 Hair fit-preview 图使用 photo-hair.py --wizard 检查轮廓警告，或对三视图条带使用 --review。头部和衣橱更改后请重新检查。'
export function hairStep(state,files){
  const node=state.nodes.hair
  if(!node||state.paused||!state.started||!['ready','working','error'].includes(node.status))return
  if(node.job)return {label:'正在贴合发型',action:'等待当前任务完成。提出更改前请先轮询。'}
  if(!files)return {label:'检查发型',action:'测量两个造型参考视图。应用可编辑修剪前需要项目文件访问权限。'}
  return {label:'贴合发型到两个视图',action:'阅读 humanoit://hair。检查 referenceViews、feedback 和当前发型。使用 humanoit_design_hair 补全缺失路径，遵守 researchOnly，替换前创建检查点，然后使用槽位 "fit-preview" 和 capture:{} 进行比较。对于照片路径，使用 reference-hair.py、family reference 和 humanoit_measure_hair_guides。在添加卷曲前先修正分缝、刘海和肩部转折。卷曲请在列出发型后使用 humanoit_curl_hair。在眼睛和脸颊高度描摹每侧的两条边缘以查找额外弯折。重新检查耳朵、衣领和刘海。'}
}