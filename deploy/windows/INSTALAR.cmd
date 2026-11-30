@echo off
chcp 65001 >nul
title INSTALAR - MotionMRO
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0deploy\windows\install.ps1"
if errorlevel 1 echo A instalação não terminou. Consulte a mensagem acima e execute INSTALAR novamente.
pause
