"""Exercise installer PowerShell against local downloads; no Windows services are started."""
import hashlib
import os
from pathlib import Path
import shutil
import re
import subprocess
import tempfile
import threading
import time
import unittest
import zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ROOT = Path(__file__).resolve().parent
PAYLOAD = b'motionmro' * 32768

class Downloads(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def do_GET(self):
        self.send_response(200)
        if self.path != '/unknown':
            self.send_header('Content-Length', str(len(PAYLOAD)))
        self.end_headers()
        if self.path == '/stalled':
            time.sleep(65)
            return
        if self.path == '/truncated':
            self.wfile.write(PAYLOAD[:1024])
            self.close_connection = True
            return
        for start in range(0, len(PAYLOAD), 65536):
            self.wfile.write(PAYLOAD[start:start + 65536])
            self.wfile.flush()
            time.sleep(0.4)

class InstallerProgress(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pwsh = os.environ.get('MRO_TEST_PWSH') or shutil.which('pwsh')
        if not cls.pwsh:
            raise unittest.SkipTest('PowerShell is required for transfer tests')
        cls.server = ThreadingHTTPServer(('127.0.0.1', 0), Downloads)
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        cls.url = f'http://127.0.0.1:{cls.server.server_port}'

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()

    def run_ps(self, body, timeout=35):
        with tempfile.TemporaryDirectory() as directory:
            script = Path(directory) / 'check.ps1'
            script.write_text(
                "$ErrorActionPreference = 'Stop'\n"
                f". '{ROOT / 'progress.ps1'}'\n" + body, encoding='utf-8-sig')
            return subprocess.run([self.pwsh, '-NoProfile', '-File', str(script)],
                                  capture_output=True, text=True, timeout=timeout)

    def test_known_size_reports_measured_percentage_and_preserves_bytes(self):
        with tempfile.TemporaryDirectory() as directory:
            file = Path(directory) / 'download'
            result = self.run_ps(f"Receive-Download '{self.url}/known' '{file}' 'FFmpeg'")
            self.assertEqual(result.returncode, 0, result.stderr)
            percentages = [int(value) for value in re.findall(r'(\d+)%', result.stdout)]
            self.assertTrue(any(0 < value < 100 for value in percentages), result.stdout)
            self.assertEqual(percentages, sorted(percentages))
            self.assertIn('100%', result.stdout)
            self.assertEqual(hashlib.sha256(file.read_bytes()).digest(), hashlib.sha256(PAYLOAD).digest())

    def test_unknown_size_reports_bytes_instead_of_fake_percentage(self):
        with tempfile.TemporaryDirectory() as directory:
            file = Path(directory) / 'download'
            result = self.run_ps(f"Receive-Download '{self.url}/unknown' '{file}' 'PostgreSQL'")
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertIn('tamanho total não informado', result.stdout)
            self.assertNotIn('25%', result.stdout)
            self.assertEqual(file.read_bytes(), PAYLOAD)

    def test_truncated_download_fails_and_removes_partial_file(self):
        with tempfile.TemporaryDirectory() as directory:
            file = Path(directory) / 'download'
            result = self.run_ps(f"Receive-Download '{self.url}/truncated' '{file}' 'FFmpeg'")
            self.assertNotEqual(result.returncode, 0)
            self.assertIn('Falha ao baixar FFmpeg', result.stderr)
            self.assertNotIn('100%', result.stdout)
            self.assertFalse(file.exists())

    def test_stalled_download_reports_wait_and_fails_after_sixty_seconds(self):
        with tempfile.TemporaryDirectory() as directory:
            file = Path(directory) / 'download'
            result = self.run_ps(f"Receive-Download '{self.url}/stalled' '{file}' 'FFmpeg'", timeout=75)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn('sem novos dados há', result.stdout)
            self.assertIn('60 segundos', result.stderr)
            self.assertFalse(file.exists())

    def test_source_copy_preserves_existing_data_and_excludes_root_dependencies(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            for name in ['src/example.ts', 'node_modules/dependency.js', '.env', '.git/config']:
                file = root / 'source' / name
                file.parent.mkdir(parents=True, exist_ok=True)
                file.write_text('source')
            (root / 'dest').mkdir()
            (root / 'dest/project.json').write_text('customer data')
            result = self.run_ps(f"Copy-SourceWithProgress '{root / 'source'}' '{root / 'dest'}'")
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertIn('100%', result.stdout)
            self.assertEqual((root / 'dest/src/example.ts').read_text(), 'source')
            self.assertEqual((root / 'dest/project.json').read_text(), 'customer data')
            self.assertFalse((root / 'dest/node_modules').exists())
            self.assertFalse((root / 'dest/.env').exists())
            self.assertFalse((root / 'dest/.git').exists())

    def test_extraction_reports_entries_and_rejects_path_escape(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            archive = root / 'safe.zip'
            with zipfile.ZipFile(archive, 'w') as z:
                z.writestr('folder/file.txt', 'MotionMRO')
                z.writestr('other.txt', 'FFmpeg')
            result = self.run_ps(f"Expand-WithProgress '{archive}' '{root / 'out'}'")
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertIn('2 de 2 itens', result.stdout)
            self.assertEqual((root / 'out/folder/file.txt').read_text(), 'MotionMRO')
            with zipfile.ZipFile(archive, 'w') as z:
                z.writestr('../escape.txt', 'blocked')
            result = self.run_ps(f"Expand-WithProgress '{archive}' '{root / 'out'}'")
            self.assertNotEqual(result.returncode, 0)
            self.assertFalse((root / 'escape.txt').exists())

    def test_long_command_reports_activity_and_propagates_failure(self):
        args = '-NoProfile -Command "Start-Sleep -Seconds 11; exit 3"'
        result = self.run_ps(f"Invoke-InstallCommand '{self.pwsh}' '{args}' 'Preparação do aplicativo'")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('em execução há', result.stdout)
        self.assertIn('código 3', result.stderr)
        self.assertNotIn('concluído', result.stdout)

    def test_installer_parses_and_every_file_download_uses_progress(self):
        result = self.run_ps(f"""
$tokens = $null; $errors = $null
[Management.Automation.Language.Parser]::ParseFile('{ROOT / 'install.ps1'}', [ref]$tokens, [ref]$errors) | Out-Null
if ($errors.Count) {{ throw ($errors | Out-String) }}
""")
        self.assertEqual(result.returncode, 0, result.stderr)
        source = (ROOT / 'install.ps1').read_text(encoding='utf-8-sig')
        self.assertNotIn('Invoke-RestMethod', source)
        self.assertNotIn('Expand-Archive', source)
        self.assertEqual(source.count('Invoke-WebRequest'), 3)  # localhost readiness, local health and production-page check only
        for line in [l for l in source.splitlines() if 'Invoke-WebRequest' in l]:
            self.assertRegex(line, r"Invoke-WebRequest 'http://(localhost|127\.0\.0\.1):")

if __name__ == '__main__':
    unittest.main()