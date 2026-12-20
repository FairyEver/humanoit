@echo off
chcp 65001 >nul
setlocal EnableExtensions DisableDelayedExpansion
title Humanoit 伴侣服务
pushd "%~dp0" || exit /b 1
if not exist "bin\node.exe" goto incomplete
if not exist "companion\main.mjs" goto incomplete
echo 使用 Humanoit 伴侣服务期间请保持此窗口打开。
echo 如需停止，请按 Ctrl+C 或关闭此窗口。
echo.
"bin\node.exe" "companion\main.mjs"
set "code=%errorlevel%"
if not "%code%"=="0" pause
popd
exit /b %code%

:incomplete
echo 请先在原始 ZIP 上选择“全部解压”，然后从解压后的文件夹启动。
pause
popd
exit /b 1
