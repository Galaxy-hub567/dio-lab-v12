# 一键启动 D.I.O Lab v1.2 本地全栈联调环境（前端 + FastAPI 后端 + SQLite 数据库）
$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$SharedVenvPython = "D:\AntigravityProjects\ADHD-web-workspace\.venv\Scripts\python.exe"
$LocalVenvPython = Join-Path $ProjectRoot ".venv\Scripts\python.exe"

if (Test-Path $LocalVenvPython) {
    $Py = $LocalVenvPython
} elseif (Test-Path $SharedVenvPython) {
    $Py = $SharedVenvPython
} else {
    $Py = "python"
}

Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "  D.I.O Lab v1.2 全栈联调服务已启动" -ForegroundColor Green
Write-Host "  1. 网站首页：      http://127.0.0.1:8000/workbench/dio-home-demo-v1.2/index.html"
Write-Host "  2. 数据管理后台：  http://127.0.0.1:8000/workbench/dio-home-demo-v1.2/collect.html"
Write-Host "     默认管理员账号：admin    默认密码：dio2026admin" -ForegroundColor Yellow
Write-Host "  3. 接口交互文档：  http://127.0.0.1:8000/docs"
Write-Host "============================================================" -ForegroundColor Cyan

Set-Location (Join-Path $ProjectRoot "backend")
& $Py -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
