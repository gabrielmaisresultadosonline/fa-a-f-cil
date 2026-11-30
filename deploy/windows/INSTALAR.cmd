@echo off
setlocal
title INSTALAR - MotionMRO
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0deploy\windows\install.ps1"
if errorlevel 1 echo A instalacao nao terminou. Consulte a mensagem acima e execute INSTALAR novamente.
pause
