import { spawnSync, spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const state=join(homedir(),'.local/share/motionmro');
const secret=createHash('sha256').update(readFileSync(join(state,'settings-key'),'utf8').trim()+':desktop-bridge').digest('hex');
const base={...process.env,MRO_DEPLOYMENT_MODE:'desktop',MRO_PUBLIC_AUTH_URL:'http://localhost:8085',APP_ORIGIN:'http://localhost:8085',MRO_DESKTOP_BRIDGE_KEY:secret};
const cmd=process.argv[2];
if(cmd==='bridge'){const p=spawn('node',[join(root,'deploy/windows/bridge.mjs')],{env:base,stdio:'inherit'});p.on('exit',c=>process.exit(c??1));}
else{const r=spawnSync('node',[join(root,'deploy/local.mjs'),cmd],{env:{...base,APP_HOST:'127.0.0.1',APP_PORT:'8080',DATA_DIR:join(state,'renders'),PUPPETEER_CACHE_DIR:join(state,'puppeteer'),UVR_MODEL_DIR:join(state,'uvr-models'),PATH:join(state,'audio-env/bin')+':'+process.env.PATH},stdio:'inherit'});process.exit(r.status??1);}
