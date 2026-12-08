@echo off
cd /d "%~dp0dashboard-web"
if not exist ".next\BUILD_ID" call npm run build
start "" http://localhost:3100
call npm run start
pause
