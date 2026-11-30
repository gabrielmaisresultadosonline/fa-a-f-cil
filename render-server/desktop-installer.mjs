import { spawn } from 'node:child_process';
import { mkdtemp, stat, rm } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
export async function streamDesktopInstaller(res) {
  const temp=await mkdtemp(join(tmpdir(),'motionmro-installer-'));
  const file=join(temp,'MotionMRO-Windows.zip');
  try{
    const root=dirname(dirname(fileURLToPath(import.meta.url)));
    await new Promise((resolve,reject)=>{const p=spawn('python3',[join(root,'deploy/windows/package.py'),file],{cwd:root,stdio:'ignore'});p.on('error',reject);p.on('exit',c=>c===0?resolve():reject(new Error('Não foi possível preparar o instalador. Atualize a VPS.')));});
    const info=await stat(file);
    res.writeHead(200,{'Content-Type':'application/zip','Content-Length':info.size,'Content-Disposition':'attachment; filename="MotionMRO-Windows.zip"','Cache-Control':'no-store'});
    const stream=createReadStream(file);
    await new Promise(resolve=>{stream.on('error',()=>{res.destroy();resolve();});res.on('close',()=>{stream.destroy();resolve();});stream.pipe(res);});
  }finally{await rm(temp,{recursive:true,force:true});}
}