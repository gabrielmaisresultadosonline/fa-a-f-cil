@echo off
setlocal
title MotionMRO - registros
set "MRO_OPEN=%LOCALAPPDATA%\MotionMRO\source\deploy\windows\abrir.ps1"
if not exist "%MRO_OPEN%" set "MRO_OPEN=%~dp0abrir.ps1"
if not exist "%MRO_OPEN%" (
  echo MotionMRO nao encontrado neste usuario. Execute INSTALAR primeiro.
  pause
  exit /b 1
)
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%MRO_OPEN%"
