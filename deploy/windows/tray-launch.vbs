' Starts tray.ps1 with no console window at all (Windows Terminal ignores PowerShell -WindowStyle Hidden).
Set a = WScript.Arguments
q = Chr(34)
cmd = q & CreateObject("WScript.Shell").ExpandEnvironmentStrings("%SystemRoot%") & "\System32\WindowsPowerShell\v1.0\powershell.exe" & q & _
  " -NoProfile -STA -WindowStyle Hidden -ExecutionPolicy Bypass -File " & q & a(0) & q & _
  " -Tools " & q & a(1) & q & " -State " & q & a(2) & q & " -App " & q & a(3) & q
CreateObject("WScript.Shell").Run cmd, 0, False
