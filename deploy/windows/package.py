"""Package source only; repository metadata, data and credentials never ship."""
import os, subprocess, zipfile, sys
from pathlib import Path
roots = {'src','public','deploy','render-server','drizzle','scripts'}
files = {'package.json','bun.lock','package-lock.json','bunfig.toml','vite.config.ts','tsconfig.json','components.json','README.md','.gitignore','vitest.config.ts','eslint.config.js','.prettierrc','.prettierignore'}
def allowed(name):
    p = Path(name)
    return bool(name) and not p.is_absolute() and '..' not in p.parts and (p.parts[0] in roots or name in files) and not any(x in {'.git','.jj','node_modules','data','.output','dist','.youtube-private','__pycache__'} for x in p.parts) and not any(x.startswith('.env') or 'cookies.txt' in x or x.endswith('.enc') for x in p.parts)
def write_entry(z, source, destination):
    if source.suffix.lower() == '.cmd':
        # cmd.exe can truncate command prefixes after a code-page switch with LF-only files.
        text = source.read_text(encoding='utf-8-sig').replace('\r\n', '\n').replace('\r', '\n')
        z.writestr(destination, text.replace('\n', '\r\n').encode('utf-8'))
    else:
        z.write(source, destination)
def package(root, destination, entries, version=None):
    with zipfile.ZipFile(destination, 'w', zipfile.ZIP_DEFLATED) as z:
        if version: z.writestr('MotionMRO/deploy/windows/VERSION', version+'\n')
        for name in entries:
            if version and name == 'deploy/windows/VERSION': continue
            if allowed(name) and (root/name).is_file(): write_entry(z, root/name, 'MotionMRO/'+name)
        for name in ['INSTALAR.cmd','ABRIR.cmd','ATUALIZAR.cmd','LEIA-ME.txt']:
            write_entry(z, root/'deploy/windows'/name,'MotionMRO/'+name)
        if z.testzip(): raise ValueError('Arquivo ZIP inválido')
if __name__ == '__main__':
    root = Path(__file__).resolve().parents[2]
    entries = subprocess.check_output(['git','ls-files','-z'], cwd=root).decode().split('\0')
    env = dict(os.environ, TZ='UTC')
    stamp = subprocess.check_output(['git','log','-1','--format=%cd','--date=format-local:%Y.%m.%d.%H%M','HEAD'], cwd=root, env=env).decode().strip()
    sha = subprocess.check_output(['git','rev-parse','--short=7','HEAD'], cwd=root).decode().strip()
    package(root, sys.argv[1], entries, f'{stamp}-{sha}')
