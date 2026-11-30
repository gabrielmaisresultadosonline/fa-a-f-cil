import tempfile, unittest, zipfile
from pathlib import Path
from package import package

class InstallerArchive(unittest.TestCase):
    def test_excludes_credentials_metadata_and_dependencies(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory)
            names=['src/example.ts','package.json','.env','src/.env.local','deploy/.git/config','render-server/node_modules/dependency.js','render-server/data/private.mp4','deploy/session.enc','deploy/cookies.txt']
            for name in names:
                p=root/name;p.parent.mkdir(parents=True,exist_ok=True);p.write_text('test')
            for name in ['INSTALAR.cmd','ABRIR.cmd','ATUALIZAR.cmd','LEIA-ME.txt']:
                p=root/'deploy/windows'/name;p.parent.mkdir(parents=True,exist_ok=True);p.write_text('test')
            package(root,root/'installer.zip',names)
            with zipfile.ZipFile(root/'installer.zip') as z:
                self.assertEqual(set(z.namelist()),{'MotionMRO/src/example.ts','MotionMRO/package.json','MotionMRO/INSTALAR.cmd','MotionMRO/ABRIR.cmd','MotionMRO/ATUALIZAR.cmd','MotionMRO/LEIA-ME.txt'})
    def test_cmd_line_endings_are_normalized_in_root_and_nested_entries(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            for name in ['INSTALAR.cmd', 'ABRIR.cmd', 'ATUALIZAR.cmd', 'LEIA-ME.txt']:
                file = root / 'deploy/windows' / name
                file.parent.mkdir(parents=True, exist_ok=True)
                file.write_bytes(b'\xef\xbb\xbf@echo off\nexit /b 0\r\npause\r')
            entries = ['deploy/windows/INSTALAR.cmd', 'deploy/windows/ABRIR.cmd', 'deploy/windows/ATUALIZAR.cmd']
            package(root, root / 'installer.zip', entries)
            with zipfile.ZipFile(root / 'installer.zip') as z:
                for name in entries + ['INSTALAR.cmd', 'ABRIR.cmd', 'ATUALIZAR.cmd']:
                    data = z.read('MotionMRO/' + name)
                    self.assertEqual(data, b'@echo off\r\nexit /b 0\r\npause\r\n')
    def test_source_launchers_are_ascii_crlf_and_use_system_powershell(self):
        folder = Path(__file__).resolve().parent
        for name in ['INSTALAR.cmd', 'ABRIR.cmd', 'ATUALIZAR.cmd']:
            with self.subTest(name=name):
                data = (folder / name).read_bytes()
                data.decode('ascii')
                self.assertGreater(data.count(b'\r\n'), 0)
                self.assertNotIn(b'\n', data.replace(b'\r\n', b''))
                self.assertIn(b'"%SystemRoot%\\System32\\WindowsPowerShell\\v1.0\\powershell.exe"', data)
                self.assertNotIn(b'chcp', data)
if __name__=='__main__':unittest.main()