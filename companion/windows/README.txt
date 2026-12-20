Humanoit 伴侣服务（Windows）

启动与连接
1. 在 ZIP 文件上选择“全部解压”，并保持解压后的文件在同一文件夹中。
2. 双击 Start Humanoit Companion.cmd，并保持其窗口打开。
3. 在 Humanoit 编辑器中选择“连接”。如出现提示，请允许本地网络访问。
   核对弹窗中的地址，并且只授权你自己的编辑器。

停止与移除
在伴侣服务窗口中按 Ctrl+C 或关闭窗口。再次启动时需要重新建立连接。
要移除便携版应用，删除其解压后的文件夹即可。它以你的用户身份运行，
自带一份 Node.js，不会安装任何系统服务。

可选的肖像发型生成（Windows 10 或更高版本，x64）
连接编辑器并打开 设置 > 集成 > 伴侣服务，选择“设置发型生成”。开始前请
仔细阅读仅限研究用途的条款和下载大小。Python 及所需模型会安装到
%USERPROFILE%\Humanoit\Runtimes 下的独立文件夹。安装和测试模型期间请
保持伴侣服务运行。兼容的 NVIDIA 系统可使用 CUDA，其他受支持的系统使用
CPU。使用限制与致谢请见 public\licenses 中的 SAFE-Hair 声明。

可选的布料烘焙（Windows x64）
如果不需要布料模拟，可跳过此步骤。设置需要联网、Git for Windows、uv，
以及 Visual Studio Build Tools 中的“使用 C++ 的桌面开发”工作负载
（包含 Windows SDK）。

  https://git-scm.com/download/win
  https://docs.astral.sh/uv/getting-started/installation/
  https://visualstudio.microsoft.com/downloads/#build-tools-for-visual-studio-2022

关闭伴侣服务，然后双击一次 Set Up Cloth Baking.cmd。确认下载，并在安装
Python 3.12、NeDO 及其依赖期间保持窗口打开。设置会测试 CPU 求解器，并在
本地测试通过时为服装选择 CUDA；其他电脑可使用 CPU 模式。检查完成后，
启动伴侣服务并重新连接。

Humanoit 会安装到 %USERPROFILE%\Humanoit；如已设置 HUMANOIT_HOME，则
安装到该位置。HUMANOIT_HOME 必须是绝对路径。除非设置了 FORMA_NEDO_HOME，
否则求解器文件会保留在其下的 Runtimes\cloth-bake 中。从旧版本安装会继续
使用 %LOCALAPPDATA%\Humanoit。移除便携版应用不会删除你的求解器文件、
项目数据和设置。

如需一并移除求解器文件，只删除 Humanoit 文件夹内的 Runtimes 和 Caches
文件夹，以及旧版本遗留的 %LOCALAPPDATA%\Humanoit\cloth-bake 和
%LOCALAPPDATA%\Humanoit\safe-hair。不要删除整个文件夹：PrivateAssets 和
Projects 存放你的扩展包和已保存的项目，%LOCALAPPDATA%\Humanoit\api-keys.json
存放你的服务商密钥。
