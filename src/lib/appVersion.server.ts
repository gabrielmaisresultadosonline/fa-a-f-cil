import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
// deploy/update-vps.sh writes the deployed commit's version here on every update.
export async function serverVersion(){
  try{return (await readFile(join(process.env['MRO_STATE_DIR']||join(homedir(),'.local/share/motionmro'),'app-version'),'utf8')).trim()||null;}catch{return null;}
}
