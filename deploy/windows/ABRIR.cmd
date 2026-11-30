@echo off
powershell.exe -NoProfile -Command "Start-ScheduledTask -TaskName 'MotionMRO - Iniciar'"
start http://localhost:8085
