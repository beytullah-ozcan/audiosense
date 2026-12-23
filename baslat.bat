@echo off
REM AudioSense: sunucuyu baslatir ve siteyi tarayicida acar
cd /d "%~dp0sunucu"
start "" cmd /c "timeout /t 5 /nobreak >nul && start http://localhost:8000"
python -m uvicorn main:app