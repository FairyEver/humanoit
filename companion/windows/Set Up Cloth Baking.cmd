@echo off
chcp 65001 >nul
setlocal EnableExtensions DisableDelayedExpansion
title Humanoit - 设置布料烘焙
pushd "%~dp0" || exit /b 1
if not exist "bin\node.exe" goto incomplete
if not exist "companion\windows\setup.mjs" goto incomplete
echo 此可选步骤会下载 Python、NeDO 布料求解器及其依赖。
echo 它需要 Git、uv 和 Visual Studio C++ Build Tools，详情见 README.txt。
echo.
"%SystemRoot%\System32\choice.exe" /M "为你的用户账户设置布料烘焙"
if not "%errorlevel%"=="1" goto cancel
if /I "%VSCMD_ARG_TGT_ARCH%"=="x64" goto install
set "vswhere=%ProgramFiles(x86)%\Microsoft Visual Studio\Installer\vswhere.exe"
if not exist "%vswhere%" goto tools
set "vsdir="
for /f "usebackq delims=" %%i in (`"%vswhere%" -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath`) do set "vsdir=%%i"
if not defined vsdir goto tools
call "%vsdir%\VC\Auxiliary\Build\vcvars64.bat"
if errorlevel 1 goto tools

:install
"bin\node.exe" "companion\windows\setup.mjs"
set "code=%errorlevel%"
pause
popd
exit /b %code%

:tools
echo 请在 Visual Studio Build Tools 中安装“使用 C++ 的桌面开发”工作负载。
goto failed
:incomplete
echo 请先在原始 ZIP 上选择“全部解压”，然后从解压后的文件夹运行设置。
:failed
pause
:cancel
popd
exit /b 1
