"""Exercise preparation rules without changing a Windows host's security settings."""
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parent

class WindowsPreparation(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pwsh = os.environ.get('MRO_TEST_PWSH') or shutil.which('pwsh')
        if not cls.pwsh:
            raise unittest.SkipTest('PowerShell required')

    def run_ps(self, body):
        with tempfile.TemporaryDirectory() as directory:
            script = Path(directory) / 'check.ps1'
            script.write_text("$ErrorActionPreference='Stop'\n"
                              f". '{ROOT / 'progress.ps1'}'\n"
                              f". '{ROOT / 'prepare.ps1'}'\n" + body, encoding='utf-8-sig')
            return subprocess.run([self.pwsh, '-NoProfile', '-File', str(script)],
                                  capture_output=True, text=True, timeout=30)

    def test_windows_8_and_81_fail_before_downloads(self):
        for version in ['6.2', '6.3']:
            with self.subTest(version=version):
                result = self.run_ps(f"Assert-WindowsRequirements ([version]'{version}') $true ([version]'5.1')")
                self.assertNotEqual(result.returncode, 0)
                self.assertIn('Windows 8/8.1', result.stderr)

    def test_windows_10_and_11_x64_accepted(self):
        for version in ['10.0.19045', '10.0.22631']:
            result = self.run_ps(f"Assert-WindowsRequirements ([version]'{version}') $true ([version]'5.1')")
            self.assertEqual(result.returncode, 0, result.stderr)

    def test_unsupported_architecture_refused(self):
        result = self.run_ps("Assert-WindowsRequirements ([version]'10.0') $false ([version]'5.1')")
        self.assertNotEqual(result.returncode, 0)

    def test_old_powershell_refused(self):
        result = self.run_ps("Assert-WindowsRequirements ([version]'10.0') $true ([version]'4.0')")
        self.assertNotEqual(result.returncode, 0)

    def test_only_https_official_hosts_and_sha256_accepted(self):
        sha = 'a' * 64
        for url, hash_value, accepted in [
            ('https://nodejs.org/dist/tool.zip', sha, True),
            ('http://nodejs.org/dist/tool.zip', sha, False),
            ('https://nodejs.org.attacker.test/tool.zip', sha, False),
            ('https://github.com/tool.zip', 'invalid', False),
            ('https://user@github.com/tool.zip', sha, False),
        ]:
            with self.subTest(url=url):
                result = self.run_ps(f"Assert-OfficialDownload '{url}' '{hash_value}'")
                self.assertEqual(result.returncode == 0, accepted, result.stderr)

    def test_unknown_files_never_unblocked_and_tampered_files_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            exe = Path(directory) / 'tool.exe'
            exe.write_text('official-tool')
            result = self.run_ps(f"""
function Unblock-File {{ throw 'Unknown file must never be unblocked' }}
if (Test-TrustedExecutable '{exe}') {{ throw 'Unknown file accepted' }}
$script:TrustCatalog['{exe}'] = (Get-FileHash '{exe}' -Algorithm SHA256).Hash
if (-not (Test-TrustedExecutable '{exe}')) {{ throw 'Verified file rejected' }}
Set-Content '{exe}' 'tampered'
if (Test-TrustedExecutable '{exe}') {{ throw 'Tampered file accepted' }}
""")
            self.assertEqual(result.returncode, 0, result.stderr)

    def test_unverified_archives_do_not_register_or_unblock_files(self):
        result = self.run_ps("""
function Register-TrustedFile { throw 'Unverified extraction trusted' }
Register-TrustedExtraction '/unknown.zip' '/unknown-folder'
""")
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_invalid_signature_prevents_unblocking(self):
        with tempfile.TemporaryDirectory() as directory:
            exe = Path(directory) / 'tool.exe'
            exe.write_text('valid-hash-but-bad-signature')
            result = self.run_ps(f"""
$script:TrustRoot = '{directory}'
function Get-AuthenticodeSignature {{ [pscustomobject]@{{Status='HashMismatch'}} }}
function Unblock-File {{ throw 'Invalid signature was unblocked' }}
Register-TrustedFile '{exe}'
""")
            self.assertNotEqual(result.returncode, 0)
            self.assertIn('HashMismatch', result.stderr)
            self.assertNotIn('Invalid signature was unblocked', result.stderr)

    def test_unknown_signature_status_on_verified_script_is_accepted(self):
        for status in ['UnknownError', 'NotSupportedFileFormat', 'THROW']:
            with tempfile.TemporaryDirectory() as directory:
                cmd = Path(directory) / 'corepack.cmd'
                cmd.write_text('@echo off')
                sig = "throw 'service down'" if status == 'THROW' else f"[pscustomobject]@{{Status='{status}'}}"
                result = self.run_ps(f"""
$script:TrustRoot = '{directory}'
function Get-AuthenticodeSignature {{ param($LiteralPath,$ErrorAction); {sig} }}
function Unblock-File {{ param($LiteralPath,$ErrorAction) }}
Register-TrustedFile '{cmd}'
if (-not $script:TrustCatalog.ContainsKey([IO.Path]::GetFullPath('{cmd}'))) {{ throw 'Not registered' }}
""")
                self.assertEqual(result.returncode, 0, result.stderr)

    def test_paths_outside_tools_and_symlinks_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / 'tools').mkdir()
            (root / 'outside.exe').write_text('unknown')
            (root / 'tools/link.exe').symlink_to(root / 'outside.exe')
            for file in [root / 'outside.exe', root / 'tools/link.exe']:
                result = self.run_ps(f"Assert-TrustedPath '{file}' '{root / 'tools'}'")
                self.assertNotEqual(result.returncode, 0)

    def test_firewall_rule_only_allows_loopback_node_ports(self):
        result = self.run_ps("""
function Get-NetFirewallRule { return @() }
function Remove-NetFirewallRule { }
function New-NetFirewallRule {
  param($Name,$DisplayName,$Direction,$Action,$Enabled,$Profile,$Program,$Protocol,$LocalAddress,$RemoteAddress,$LocalPort)
  if ($LocalAddress -ne '127.0.0.1' -or $RemoteAddress -ne '127.0.0.1') { throw 'Network access opened' }
  if (($LocalPort -join ',') -ne '8085,4410,54321,54380,54340') { throw 'Unexpected ports' }
  if ($Program -ne '/tools/node.exe' -or $Action -ne 'Allow' -or $Direction -ne 'Inbound' -or $Protocol -ne 'TCP') { throw 'Wrong firewall scope' }
  $script:ruleCreated = $true
}
Set-LocalCommunication '/tools/node.exe'
if (-not $script:ruleCreated) { throw 'Rule not created' }
""")
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_verified_archive_is_registered_moved_and_copied_before_execution(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            result = self.run_ps(f"""
$script:TrustRoot = '{root}'
function Get-AuthenticodeSignature {{ [pscustomobject]@{{Status='NotSigned'}} }}
function Unblock-File {{ param($LiteralPath,$ErrorAction); $script:unblocked += @($LiteralPath) }}
$zip = '{root / 'official.zip'}'
$source = '{root / 'files'}'
New-Item -ItemType Directory $source | Out-Null
Set-Content (Join-Path $source 'tool.exe') 'official-tool'
Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::CreateFromDirectory($source, $zip)
$script:TrustedDownloads[$zip] = (Get-FileHash $zip -Algorithm SHA256).Hash
Expand-WithProgress $zip '{root / 'extracted'}'
if (-not (Test-TrustedExecutable '{root / 'extracted/tool.exe'}')) {{ throw 'Extraction not trusted' }}
Move-TrustedDirectory '{root / 'extracted'}' '{root / 'installed'}'
Copy-TrustedExecutable '{root / 'installed/tool.exe'}' '{root / 'tool.exe'}'
if (-not (Test-TrustedExecutable '{root / 'tool.exe'}')) {{ throw 'Copy not verified' }}
if ($script:unblocked.Count -ne 2) {{ throw 'Wrong unblock count' }}
Set-Content '{root / 'installed/unexpected.dll'}' 'unknown'
if (Test-TrustedDirectory '{root / 'installed'}') {{ throw 'Unknown DLL accepted' }}
""")
            self.assertEqual(result.returncode, 0, result.stderr)

    def test_permission_denial_stops_before_downloads(self):
        result = self.run_ps("""
function Get-CimInstance { [pscustomobject]@{Version='10.0.22631'} }
function Get-PSDrive { [pscustomobject]@{Free=20GB} }
function Set-MotionFolderAccess { throw [UnauthorizedAccessException]::new('Denied by Windows policy') }
function Receive-Download { throw 'Download started before permission check' }
$env:PROCESSOR_ARCHITECTURE='AMD64'; $env:PROCESSOR_ARCHITEW6432=''
Initialize-WindowsPreparation 'C:\MotionMRO' 'C:\data' 'S-1-5-21-1-2-3-4'
""")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('Denied by Windows policy', result.stderr)
        self.assertNotIn('Download started', result.stderr)

    def test_all_installer_scripts_parse(self):
        result = self.run_ps(f"""
foreach ($file in (Get-ChildItem '{ROOT}' -Filter '*.ps1')) {{
  $tokens=$null; $errors=$null
  [Management.Automation.Language.Parser]::ParseFile($file.FullName,[ref]$tokens,[ref]$errors) | Out-Null
  if ($errors.Count) {{ throw ($errors | Out-String) }}
}}
""")
        self.assertEqual(result.returncode, 0, result.stderr)

if __name__ == '__main__':
    unittest.main()