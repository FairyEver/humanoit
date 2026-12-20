export const companionPurpose='安装到你的电脑后，伴侣服务会准备角色文件，并在设备支持时使用你的 GPU 进行布料模拟和 3D 发型生成。'

// Use the exact same locally constructed, hash-pinned command for both choices.
export function installInstructions({terminal,command},origin){
  return [
    '请在我打开 '+origin+' 的这台电脑上启动 Humanoit 伴侣服务。'+companionPurpose,
    '如果伴侣服务已在运行，请保持运行，并帮我重新连接。否则，请使用下面的命令完成首次设置和恢复。该命令会在我的电脑上查找此版本并启动经验证的副本，无需重新安装。如果该版本缺失，它会验证下载内容，将其安装到我的主目录，并在需要时配置 Node.js 和 Python 工具。',
    '请以我的用户身份运行这条 '+terminal+' 命令，不要使用管理员权限。如果你无法在这台电脑上运行命令，请告诉我如何自行运行。不要停止正在运行的服务、删除文件或绕过验证。',
    '```'+(terminal==='PowerShell'?'powershell':'sh')+'\n'+command+'\n```',
    '请保持该进程运行，并检查其输出中是否出现“Humanoit 伴侣服务已就绪”。如果设置失败，请报告错误并停止。要诊断缺失的工具，请使用安装程序的 Node 可执行文件，在安装目录中运行 services/character-tools/setup.mjs --check。',
    '就绪后，请告诉我返回 Humanoit。已保存的连接应会自动恢复。如有提示，我会点击连接、确认地址是 '+origin+' 并选择允许连接。发布方条款和下载将由我在编辑器中自行审阅并选择。所有批准、模型下载和解码器安装都请留给我操作。'
  ].join('\n\n')
}
