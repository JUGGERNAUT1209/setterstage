@echo off
rem Setter Stage (portable). Double-click to start. To stop it, choose Quit in the Project menu.
cd /d "%~dp0"
if "%~1"=="run" goto run
start "Setter Stage" /min cmd /c ".\%~nx0" run
exit /b
:run
title Setter Stage
set SETTERSTAGE_OPEN=1
set "NODE_EXE=node"
if exist runtime\node.exe set "NODE_EXE=runtime\node.exe"
rem A copy made from the source has to be set up once. This needs Node.js 22 or newer from nodejs.org.
if exist dist\index.html goto start
echo Setting up Setter Stage for the first time. This takes a minute or two.
call npm install && call npm run build && node tools\get_ffmpeg.mjs
if not exist dist\index.html (echo. & echo Setup did not finish. Install Node.js 22 or newer from nodejs.org, then try again. & pause & exit /b 1)
:start
"%NODE_EXE%" server\index.js 2>setterstage-error.log
if errorlevel 1 start "Setter Stage stopped" cmd /k "echo Setter Stage stopped because of a problem: & echo. & type setterstage-error.log"
