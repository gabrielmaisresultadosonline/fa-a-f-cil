@echo off
setlocal
title ATUALIZAR - MotionMRO
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0deploy\windows\install.ps1" -Update
if errorlevel 1 echo A atualizacao nao terminou. Consulte a mensagem acima e execute ATUALIZAR novamente.
pause
