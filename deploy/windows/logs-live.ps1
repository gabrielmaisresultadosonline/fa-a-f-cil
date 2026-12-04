# Live log window opened from the clock icon; closing it never stops MotionMRO.
param([Parameter(Mandatory)][string]$State)
. (Join-Path $PSScriptRoot 'autostart.ps1')
$Host.UI.RawUI.WindowTitle = 'MotionMRO - registros ao vivo (pode fechar)'
Write-Host 'Registros ao vivo do MotionMRO. Fechar esta janela NAO encerra o servidor.' -ForegroundColor Cyan
Watch-MroLogs $State
