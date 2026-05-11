@echo off
setlocal EnableExtensions
cd /d "%~dp0"

git config core.hooksPath git-hooks
if errorlevel 1 (
    echo [错误] 无法设置 core.hooksPath，请确认已安装 Git 且在本仓库根目录执行。
    exit /b 1
)

REM 与 Unix 下 chmod +x 对齐：若已安装 Git Bash，则为钩子脚本加上可执行位
where bash >nul 2>&1
if not errorlevel 1 (
    bash -c "chmod +x git-hooks/*" 2>nul
)

echo Git 钩子配置完成！已默认启用 git-hooks 目录下的钩子
exit /b 0
