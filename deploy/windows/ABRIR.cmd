@echo off
setlocal
title ABRIR - MotionMRO
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -Command "Start-ScheduledTask -TaskName 'MotionMRO - Iniciar'"
if errorlevel 1 (
  echo Nao foi possivel iniciar o MotionMRO. Execute INSTALAR primeiro.
  pause
  exit /b 1
)
echo Verificando o servidor local do MotionMRO...
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -Command "for($i=0;$i -lt 90;$i++){try{Invoke-WebRequest 'http://localhost:8085/' -UseBasicParsing -TimeoutSec 3|Out-Null;exit 0}catch{Start-Sleep -Seconds 2}};exit 1"
if errorlevel 1 (
  echo O servidor local ainda nao respondeu. Aguarde um minuto e abra novamente.
  pause
  exit /b 1
)
start "" "http://localhost:8085"
