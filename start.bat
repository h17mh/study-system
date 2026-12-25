@echo off
setlocal
title Study System
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 goto nonode
node -e "process.exit(process.features.typescript?0:1)"
if errorlevel 1 goto oldnode

if not exist "node_modules\vite\bin\vite.js" goto install
if not exist "node_modules\@hono\node-server\package.json" goto install
goto run

:install
echo First run: installing packages, this needs internet once...
call npm install
if errorlevel 1 goto failed

:run
rem Builds if the sources changed, serves on 127.0.0.1:4747 and opens the browser.
rem If it is already running, it only opens the page.
node "scripts\launch.ts"
if errorlevel 3 if not errorlevel 4 goto restart
if errorlevel 1 goto failed
exit /b 0

:restart
powershell -NoProfile -ExecutionPolicy Bypass -File "scripts\message.ps1" restart
exit /b 0

:nonode
powershell -NoProfile -ExecutionPolicy Bypass -File "scripts\message.ps1" nonode
exit /b 1

:oldnode
powershell -NoProfile -ExecutionPolicy Bypass -File "scripts\message.ps1" oldnode
exit /b 1

:failed
powershell -NoProfile -ExecutionPolicy Bypass -File "scripts\message.ps1" failed
pause
exit /b 1
