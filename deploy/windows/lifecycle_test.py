"""Database shutdown regressions without touching a real customer's database."""
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parent

class InstallerLifecycle(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pwsh = os.environ.get('MRO_TEST_PWSH') or shutil.which('pwsh')
        if not cls.pwsh:
            raise unittest.SkipTest('PowerShell is required for lifecycle tests')

    def run_ps(self, body):
        with tempfile.TemporaryDirectory() as directory:
            file = Path(directory) / 'check.ps1'
            file.write_text("$ErrorActionPreference = 'Stop'\n"
                            f". '{ROOT / 'lifecycle.ps1'}'\n" + body, encoding='utf-8-sig')
            return subprocess.run([self.pwsh, '-NoProfile', '-File', str(file)],
                                  capture_output=True, text=True, timeout=20)

    def test_missing_or_uninitialized_database_never_invokes_pg_ctl(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            exe = root / 'pg_ctl.exe'
            data = root / 'pgdata'
            for tool_exists, directory_exists in [(False, False), (True, False), (True, True)]:
                with self.subTest(tool_exists=tool_exists, directory_exists=directory_exists):
                    if tool_exists:
                        exe.write_text('unused')
                    if directory_exists:
                        data.mkdir(exist_ok=True)
                        (data / 'customer-file').write_text('preserve')
                    result = self.run_ps(f"""
function Invoke-PostgresControl {{ throw 'pg_ctl must not run before initialization' }}
Stop-ExistingPostgres '{exe}' '{data}'
""")
                    self.assertEqual(result.returncode, 0, result.stderr)
                    self.assertFalse((data / 'PG_VERSION').exists())
                    if directory_exists:
                        self.assertEqual((data / 'customer-file').read_text(), 'preserve')

    def check_initialized(self, status, shutdown, expected_calls, succeeds):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            exe = root / 'pg_ctl.exe'
            exe.write_text('unused')
            data = root / 'pg data'
            data.mkdir()
            (data / 'PG_VERSION').write_text('17')
            (data / 'customer-file').write_text('preserve')
            calls = root / 'calls.txt'
            result = self.run_ps(f"""
function Invoke-PostgresControl([string]$Executable, [string]$Arguments) {{
  Add-Content -LiteralPath '{calls}' -Value $Arguments
  if ($Arguments.StartsWith('status ')) {{ return {status} }}
  return {shutdown}
}}
Stop-ExistingPostgres '{exe}' '{data}'
""")
            self.assertEqual(result.returncode == 0, succeeds, result.stderr)
            actual = calls.read_text().splitlines()
            self.assertEqual(len(actual), expected_calls)
            self.assertEqual(actual[0], f'status -D "{data}"')
            if expected_calls == 2:
                self.assertEqual(actual[1], f'stop -w -t 120 -D "{data}" -m fast')
            self.assertEqual((data / 'PG_VERSION').read_text(), '17')
            self.assertEqual((data / 'customer-file').read_text(), 'preserve')
            return result

    def test_already_stopped_database_skips_shutdown(self):
        self.check_initialized(status=3, shutdown=1, expected_calls=1, succeeds=True)

    def test_running_database_stops_before_files_are_replaced(self):
        self.check_initialized(status=0, shutdown=0, expected_calls=2, succeeds=True)

    def test_real_shutdown_failure_blocks_update_without_deleting_data(self):
        result = self.check_initialized(status=0, shutdown=1, expected_calls=2, succeeds=False)
        self.assertIn('código 1', result.stderr)

    def test_invalid_database_status_blocks_update(self):
        result = self.check_initialized(status=4, shutdown=0, expected_calls=1, succeeds=False)
        self.assertIn('código 4', result.stderr)

    def test_native_stderr_is_not_a_powershell_terminating_error(self):
        result = self.run_ps(f"""
$code = Invoke-PostgresControl '{self.pwsh}' '-NoProfile -Command "[Console]::Error.WriteLine(123); exit 3"'
if ($code -ne 3) {{ throw 'Native exit code was not preserved' }}
""")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn('123', result.stderr)

class OrphanedServices(InstallerLifecycle):
    def test_only_motionmro_tool_processes_are_selected(self):
        with tempfile.TemporaryDirectory() as directory:
            tools = Path(directory) / 'MotionMRO' / 'tools'
            other = Path(directory) / 'Other'
            result = self.run_ps(f"""
$list = @(
  [pscustomobject]@{{ Name='node.exe'; ProcessId=11; ExecutablePath='{tools / 'node.exe'}' }},
  [pscustomobject]@{{ Name='postgrest.exe'; ProcessId=12; ExecutablePath='{tools / 'postgrest' / 'postgrest.exe'}' }},
  [pscustomobject]@{{ Name='node.exe'; ProcessId=13; ExecutablePath='{other / 'node.exe'}' }},
  [pscustomobject]@{{ Name='node.exe'; ProcessId=14; ExecutablePath='{str(tools) + '-copy'}/node.exe' }},
  [pscustomobject]@{{ Name='postgres.exe'; ProcessId=15; ExecutablePath='{tools / 'pgsql' / 'bin' / 'postgres.exe'}' }},
  [pscustomobject]@{{ Name='node.exe'; ProcessId=16; ExecutablePath=$null }}
)
(Select-MotionMROProcesses $list '{tools}' | ForEach-Object ProcessId) -join ','
""")
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual(result.stdout.strip(), '11,12')

if __name__ == '__main__':
    unittest.main()