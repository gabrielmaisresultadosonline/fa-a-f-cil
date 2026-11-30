"""Run real native children to verify successful stages and exact failure codes."""
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parent

class InstallerProcess(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pwsh = os.environ.get('MRO_TEST_PWSH') or shutil.which('pwsh')
        if not cls.pwsh:
            raise unittest.SkipTest('PowerShell is required for native process tests')

    def run_ps(self, body):
        with tempfile.TemporaryDirectory() as directory:
            file = Path(directory) / 'check.ps1'
            file.write_text("$ErrorActionPreference = 'Stop'\n"
                            f". '{ROOT / 'progress.ps1'}'\n" + body, encoding='utf-8-sig')
            return subprocess.run([self.pwsh, '-NoProfile', '-File', str(file)],
                                  capture_output=True, text=True, timeout=35)

    def test_successful_database_stage_continues_to_next_stage(self):
        with tempfile.TemporaryDirectory() as directory:
            marker = Path(directory) / 'continued'
            result = self.run_ps(f"""
Invoke-InstallCommand '{self.pwsh}' '-NoProfile -Command "Write-Output 123; exit 0"' 'Configuração do banco'
Set-Content -LiteralPath '{marker}' -Value 'next stage'
""")
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual(marker.read_text().strip(), 'next stage')

    def test_fast_children_preserve_zero_and_nonzero_exit_codes(self):
        result = self.run_ps(f"""
foreach ($code in @(0, 1, 3, 17, 0, 0, 0, 0)) {{
  $p = Start-InstallerProcess '{sys.executable}' ('-c "import sys; sys.exit(' + $code + ')"')
  try {{
    $p.WaitForExit()
    if ($null -eq $p.ExitCode -or $p.ExitCode -ne $code) {{ throw "Expected $code, got $($p.ExitCode)" }}
  }} finally {{ $p.Dispose() }}
}}
""")
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_failed_stage_does_not_continue(self):
        with tempfile.TemporaryDirectory() as directory:
            marker = Path(directory) / 'continued'
            result = self.run_ps(f"""
Invoke-InstallCommand '{sys.executable}' '-c "import sys; sys.exit(17)"' 'Configuração do banco'
Set-Content -LiteralPath '{marker}' -Value 'must not continue'
""")
            self.assertNotEqual(result.returncode, 0)
            self.assertIn('código 17', result.stderr)
            self.assertFalse(marker.exists())

    def test_cmd_quoting_and_elevation_use_explicit_process_info(self):
        result = self.run_ps(r"""
$env:ComSpec = 'cmd.exe'
$info = New-InstallerProcessInfo 'C:\Program Files\MotionMRO\npm.cmd' 'ci --omit=dev'
if ($info.UseShellExecute -or $info.FileName -ne 'cmd.exe') { throw 'CMD wrapper missing' }
if ($info.Arguments -ne '/d /s /c ""C:\Program Files\MotionMRO\npm.cmd" ci --omit=dev"') { throw 'Invalid CMD quoting' }
$info = New-InstallerProcessInfo 'powershell.exe' '-NoProfile' -Elevated
if (-not $info.UseShellExecute -or $info.Verb -ne 'runas') { throw 'Elevation missing' }
""")
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_missing_executable_fails_instead_of_reporting_success(self):
        result = self.run_ps("Start-InstallerProcess '/nonexistent/motionmro-tool' ''")
        self.assertNotEqual(result.returncode, 0)

if __name__ == '__main__':
    unittest.main()