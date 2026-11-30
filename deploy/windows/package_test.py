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
if __name__=='__main__':unittest.main()