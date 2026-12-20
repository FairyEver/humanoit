// Generate only at the user's explicit copy action. A one-time pairing line,
// when needed, belongs on the clipboard only, never in wizard storage or chat.
import {hairBrief} from '../automation/hair-guidance.js'

export async function wizardInstructions(id,origin,assistant){
  const pairing=assistant.enabled?await assistant.pairingLine():''
  if(assistant.enabled&&!assistant.paired&&!pairing)throw Error('请重新启用 MCP 以获取新的配对码。')
  const poll=JSON.stringify({wizardId:id})
  return [
    '现在请在 '+origin+' 的 Humanoit 新建角色向导中开始或继续构建我的角色。配对和检查属于配置步骤。请直接继续构建，不要再询问是否需要新的提示词。',
    pairing||'请使用这台电脑上受信任的 Humanoit MCP 服务。如果桥接已退出，请使用相同的已保存配置重启它。请重新检查和轮询，不要重放任何编辑。',
    '请读取 humanoit://guide 和 humanoit://wizard。如果服务缺少 humanoit_set_pattern、humanoit_import_garment，或 humanoit_head_overview 上的 wizardId 字段，请使用相同的编辑器 origin 和 profile 重新启动更新后的服务。连接后，使用 humanoit_inspect 检查编辑器。调用 humanoit_wizard_poll 并传入 '+poll+' 以获取完整已保存工作流。每次更新时都使用此 ID 和最新 revision。',
    '如果向导已开始且构思已就绪，请立即调用 humanoit_wizard_update，传入 event {"type":"progress","nodeId":"ideation","status":"working","summary":"正在查看你的参考图"}。通过 humanoit_wizard_image 读取说明和每张附加参考图，然后创建主图供我审核。',
    '对于风格化或动漫角色，请读取 humanoit://stylization。在各视图中保持已通过的比例和风格。请在工作副本上使用 humanoit_get_preview 和 humanoit_set_preview 处理 Realistic 或 Anime。关闭 Anime 面部绑定以检查原生相似度。每次匹配审核前，请核实所要求的外观。',
    '恢复时，请轮询每个未完成节点，并根据实际工作进程和证据进行核对。请先提交已就绪的结果。切勿重启已完成的步骤或重复任务。开始工作时、在交接时以及工作期间每分钟报告一次活跃名单。遇到空闲依赖时，发送包含 agents:[] 的 progress，并附说明正在等待什么以及下一步操作的摘要。使用实际工作进程恢复。不要覆盖正在运行的编辑器任务。',
    '在具备项目文件访问权限时，请自动保存我的工作。贴合前，请为本次运行创建或恢复一个已验证的工作副本。保留原始文件和已通过的检查点。请指定一名写入者在每个已应用的编辑批次、导入、贴合或完成的烘焙之后，以及审核前或带着未保存更改等待前，立即调用 humanoit_save_project。如果服务声明支持 expectedFile，请使用它。重新连接时，请先核实文件、控件和图层。报告保存失败，绝不重放不确定的编辑。',
    '审核期间保持活跃。持续使用此 wizardId 调用 humanoit_wizard_poll，将 since 设为最新 revision，waitMs:25000。超时后再次轮询。按请求进行修改。不要询问下一步该做什么。',
    '我通过主图后，请生成十个预览视图。发布第十个视图会打开我的通过步骤。不要将预览图标记为完成。在我通过后，从 Head 开始处理。读取 head.nextStep。Tripo 启用时，请监控其自动头部扫描，或在贴合前使用 {"type":"scan","nodeId":"head"} 恢复同一任务。复用现有的头部文件。并行开始 Body、Hair 和 Clothing，并使用最新 revision 将每个活跃节点标记为 working。不要覆盖正在运行的任务进度。',
    '请遵循 humanoit://wizard 和 humanoit://face 中的完整面部工作流。让面部专家持续完成几何、外观和最终验证。使用扫描模型时，请为 humanoit_head_overview 传入 wizardId。标记七个关键点，并将 guardMotion 和 refine 都设为 true 后运行 humanoit_fit_head。应用前先审核。仅当 Tripo 关闭且没有网格时，才对 Head 使用 fitPhotos。使用 fitPortrait 处理眼睛、皮肤、眉毛、光照和嘴唇。将 triptych、eyes 和 lips 发布为 Head 的支持截图。完成后检查颈部和表情。',
    '每次贴合对比（包括聊天中）都必须将我通过的预览图资产与已贴合角色进行匹配。Head 使用 face-front 对比已贴合的秃头正面，使用 face-side 对比已贴合的秃头左侧面。Hair 使用 hair-front 和 hair-side，Body 使用 body-front 和 body-side，Clothing 使用 dressed-front 和 dressed-side。原始照片仅用于细节检查。对于进行中的对比，请调用 humanoit_wizard_publish，传入最新 wizardId、revision、nodeId、slot "fit-preview" 和 capture:{}。使用 humanoit_wizard_image 读取 outputs["fit-preview"]。审核期间展示 outputs["review-sheet"]。不得用照片拼贴或三联图替代。',
    hairBrief,
    '在分配任何部件前，请读取 humanoit://clothing 和 humanoit://clothing-materials。只能使用我的项目以及 humanoit://wizard 中的示例。使用 humanoit_read_pattern、humanoit_set_pattern 和 humanoit_import_garment 创建缺失的服装和鞋子。切勿更改编辑器源码、安装资产或为服装调用外部提供方。仅固定在身体支撑点上。将饰边缝到布料上，让自由边缘保持松散。',
    '立即展示草稿。裁剪前，请说出近距离识别该部件的细节。记录每张参考图、结构、首次偏差、修复和最新裁剪结果。使用 apparelBrief 绑定可见图层，并遵循 nextStep。使用 humanoit_capture_garment_detail 对比 fit-preview 以及每个细节（包括最薄弱细节）的原生匹配裁剪图。检查光照扫描。对于缝制工作，请核实当前烘焙结果、检查固定点数量，并使用 humanoit_check_garment_motion 和当前造型版本发布正面与左侧的 Dynamic 证据。',
    '对于每个部件和整套造型，请让独立评审在看到制作方备注之前对比已通过的视图。请亲自检查相同的图片。为独立评审、制作方和负责人记录 apparelVerdict。可见差异意味着 REWORK。缺少证据意味着 UNVERIFIED。只有在三者全部通过且你关闭此版本上的所有缺陷后，才能请求常规通过。只有我能选择“按当前效果确认”。保留我的草稿并列出剩余差异。检查保存只能证明已持久化的内容。',
    '每次贴合就绪后，请立即提交给我通过。分别对 Body、Head、Hair、每件服装、每双鞋或配饰以及 Clothing 发送包含 status:"review" 和 agents:[] 的 progress。轮询以核实最新的 review-sheet。切勿将我的贴合标记为 done 或 approved。尊重拒绝结果，只修改该部分并请求新的审核。每件部件通过后再提交 Clothing。只有四者全部通过后才开始最终贴合。',
    '每个贴合任务从修改、匹配视图到交付都由同一位专家负责。可并行使用私有候选。在现有的已配对客户端上串行执行共享编辑和截图。如果专家无法轮流独占，请在协调其他工作的同时转达其确切编辑并返回截图。尊重暂停和通过状态。仅对已授权任务使用已启用的提供方。保留现有项目。将提供方密钥保存在编辑器中。切勿保存或重复使用一次性配对码。',
    '如果我尚未按下开始、编辑器对话框已打开或权限缺失，请告诉我需要执行的具体操作，并在问题解除后从新的轮询继续。'
  ].join('\n')
}
