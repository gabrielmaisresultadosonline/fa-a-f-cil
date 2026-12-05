# MotionMRO corner gadget: shows admin notices (state\notices\pending.json written by bridge.mjs) above every window.
# Dot-sourced by tray.ps1. Own borderless windows, never Windows toasts; they never take focus and close completely.
if (-not ('MroGadgetForm' -as [type])) {
  Add-Type -ReferencedAssemblies System.Windows.Forms, System.Drawing -TypeDefinition @'
using System.Windows.Forms;
public class MroGadgetForm : Form {
  protected override bool ShowWithoutActivation { get { return true; } }
  protected override CreateParams CreateParams { get {
    CreateParams p = base.CreateParams;
    p.ExStyle |= 0x08000000 | 0x00000080 | 0x00000008; // WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW | WS_EX_TOPMOST
    return p; } }
}
'@
}
$script:GadgetDir = Join-Path $State 'notices'
$script:GadgetSeen = @{}
$script:Gadgets = New-Object System.Collections.ArrayList
$script:GadgetIcon = Join-Path $App 'deploy\windows\assets\motionmro.png'

function Send-GadgetEvent([string]$Id, [string]$Event) {
  try {
    $dir = Join-Path $script:GadgetDir 'events'; New-Item -ItemType Directory -Force -Path $dir | Out-Null
    Set-Content -LiteralPath (Join-Path $dir "$Id-$Event.evt") -Value (Get-Date -Format o)
  } catch {}
}
# Newest at the bottom; older gadgets slide up.
function Update-GadgetStack {
  $area = [Windows.Forms.Screen]::PrimaryScreen.WorkingArea
  $y = $area.Bottom - 16
  for ($i = $script:Gadgets.Count - 1; $i -ge 0; $i--) {
    $g = $script:Gadgets[$i]; $y -= $g.Height
    $g.Tag.TargetTop = $y; $g.Left = $area.Right - $g.Width - 16
    $y -= 12
  }
}
function Close-Gadget($Form, [string]$Event) {
  if ($Form.Tag.Closing) { return }
  $Form.Tag.Closing = $true
  if ($Event) { Send-GadgetEvent $Form.Tag.Id $Event }
}
function Show-Gadget($N) {
  $f = New-Object MroGadgetForm
  $f.FormBorderStyle = 'None'; $f.ShowInTaskbar = $false; $f.TopMost = $true; $f.StartPosition = 'Manual'
  $f.BackColor = [Drawing.Color]::FromArgb(16, 18, 24); $f.Width = 360; $f.Opacity = 0
  $f.Tag = [pscustomobject]@{ Id = $N.id; TargetTop = 0; Closing = $false; Born = Get-Date; Duration = [int]$N.durationSeconds }
  $amber = [Drawing.Color]::FromArgb(251, 191, 36); $white = [Drawing.Color]::White
  $y = 12
  $logo = New-Object Windows.Forms.PictureBox; $logo.SetBounds(14, $y, 20, 20); $logo.SizeMode = 'Zoom'
  if (Test-Path -LiteralPath $script:GadgetIcon) { $logo.Image = [Drawing.Image]::FromFile($script:GadgetIcon) }
  $brand = New-Object Windows.Forms.Label; $brand.Text = 'MotionMRO'; $brand.ForeColor = $amber; $brand.SetBounds(40, $y + 2, 200, 18); $brand.Font = New-Object Drawing.Font('Segoe UI', 9, [Drawing.FontStyle]::Bold)
  $x = New-Object Windows.Forms.Label; $x.Text = [char]0x2715; $x.ForeColor = [Drawing.Color]::FromArgb(170, 170, 180); $x.SetBounds(326, $y, 22, 22); $x.Cursor = 'Hand'; $x.Font = New-Object Drawing.Font('Segoe UI', 11)
  $x.add_Click({ param($s) Close-Gadget $s.FindForm() 'closed' })
  $f.Controls.AddRange(@($logo, $brand, $x)); $y += 30
  if ($N.imageUrl) {
    try {
      $wc = New-Object Net.WebClient; $bytes = $wc.DownloadData([string]$N.imageUrl)
      $pic = New-Object Windows.Forms.PictureBox; $pic.SetBounds(0, $y, 360, 140); $pic.SizeMode = 'Zoom'; $pic.BackColor = [Drawing.Color]::Black
      $pic.Image = [Drawing.Image]::FromStream((New-Object IO.MemoryStream(, $bytes))); $f.Controls.Add($pic); $y += 148
    } catch {}
  }
  $t = New-Object Windows.Forms.Label; $t.Text = [string]$N.title; $t.ForeColor = $white; $t.Font = New-Object Drawing.Font('Segoe UI', 11, [Drawing.FontStyle]::Bold)
  $t.MaximumSize = New-Object Drawing.Size(330, 0); $t.AutoSize = $true; $t.Location = New-Object Drawing.Point(14, $y); $f.Controls.Add($t); $y += $t.PreferredHeight + 4
  if ($N.body) {
    $b = New-Object Windows.Forms.Label; $b.Text = [string]$N.body; $b.ForeColor = [Drawing.Color]::FromArgb(200, 200, 210); $b.Font = New-Object Drawing.Font('Segoe UI', 9.5)
    $b.MaximumSize = New-Object Drawing.Size(330, 0); $b.AutoSize = $true; $b.Location = New-Object Drawing.Point(14, $y); $f.Controls.Add($b); $y += $b.PreferredHeight + 6
  }
  if ($N.buttonText -and $N.buttonUrl) {
    $btn = New-Object Windows.Forms.Button; $btn.Text = [string]$N.buttonText; $btn.FlatStyle = 'Flat'; $btn.FlatAppearance.BorderSize = 0
    $btn.BackColor = $amber; $btn.ForeColor = [Drawing.Color]::Black; $btn.Font = New-Object Drawing.Font('Segoe UI', 9.5, [Drawing.FontStyle]::Bold)
    $btn.AutoSize = $true; $btn.Padding = New-Object Windows.Forms.Padding(8, 2, 8, 2); $btn.Location = New-Object Drawing.Point(14, ($y + 4)); $btn.Cursor = 'Hand'
    $url = [string]$N.buttonUrl
    if ($url -match '^(https://|http://localhost:8085/)') {
      $btn.Tag = $url
      $btn.add_Click({ param($s) try { Start-Process ([string]$s.Tag) } catch {}; Send-GadgetEvent $s.FindForm().Tag.Id 'clicked'; Close-Gadget $s.FindForm() 'closed' })
      $f.Controls.Add($btn); $y += 44
    }
  }
  $f.Height = $y + 12
  $f.add_Paint({ param($s, $e) $e.Graphics.DrawRectangle((New-Object Drawing.Pen([Drawing.Color]::FromArgb(110, 251, 191, 36))), 0, 0, $s.Width - 1, $s.Height - 1) })
  [void]$script:Gadgets.Add($f)
  Update-GadgetStack
  $area = [Windows.Forms.Screen]::PrimaryScreen.WorkingArea
  $f.Top = $area.Bottom + 10
  $f.Show()
  Send-GadgetEvent $N.id 'shown'
  Write-TrayLog "Aviso exibido: $($N.title)"
}
# 30 fps animation: slide up / fade in on arrival, fade out and dispose on close or timeout.
$script:GadgetAnim = New-Object Windows.Forms.Timer
$script:GadgetAnim.Interval = 33
$script:GadgetAnim.add_Tick({
  foreach ($g in @($script:Gadgets)) {
    $tag = $g.Tag
    if (-not $tag.Closing -and $tag.Duration -gt 0 -and ((Get-Date) - $tag.Born).TotalSeconds -ge $tag.Duration) { Close-Gadget $g 'closed' }
    if ($tag.Closing) {
      $g.Opacity = [Math]::Max(0, $g.Opacity - 0.12); $g.Left += 6
      if ($g.Opacity -le 0) { $script:Gadgets.Remove($g); $g.Close(); $g.Dispose(); Update-GadgetStack }
      continue
    }
    if ($g.Opacity -lt 0.97) { $g.Opacity = [Math]::Min(0.97, $g.Opacity + 0.08) }
    $d = $tag.TargetTop - $g.Top
    if ([Math]::Abs($d) -gt 1) { $g.Top += [int]([Math]::Ceiling([Math]::Abs($d) / 5) * [Math]::Sign($d)) } else { $g.Top = $tag.TargetTop }
  }
  if (-not $script:Gadgets.Count) { $script:GadgetAnim.Stop() }
})
$script:GadgetPoll = New-Object Windows.Forms.Timer
$script:GadgetPoll.Interval = 3000
$script:GadgetPoll.add_Tick({
  try {
    $file = Join-Path $script:GadgetDir 'pending.json'
    if (-not (Test-Path -LiteralPath $file)) { return }
    $items = @(Get-Content -LiteralPath $file -Raw -Encoding UTF8 | ConvertFrom-Json)
    foreach ($n in $items) {
      if (-not $n -or -not $n.id -or $script:GadgetSeen.ContainsKey([string]$n.id)) { continue }
      if ($script:Gadgets.Count -ge 4) { break }
      $script:GadgetSeen[[string]$n.id] = $true
      Show-Gadget $n
      $script:GadgetAnim.Start()
    }
  } catch { Write-TrayLog "Avisos: $($_.Exception.Message)" }
})
$script:GadgetPoll.Start()
