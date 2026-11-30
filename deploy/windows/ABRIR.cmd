@echo off
setlocal
title ABRIR - MotionMRO
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -Command "Start-ScheduledTask -TaskName 'MotionMRO - Iniciar'"
if errorlevel 1 (
  echo Nao foi possivel iniciar o MotionMRO. Execute INSTALAR primeiro.
  pause
  exit /b 1
)
start "" "http://localhost:8085"
