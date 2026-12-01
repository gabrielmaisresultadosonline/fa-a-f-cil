// Versions look like "2026.12.01.1323-abc1234" (UTC commit time + commit). Older installs used "2026.11.30.3".
function parts(v:string){return (v.split('-')[0]||'').split('.').map(n=>Number.parseInt(n,10)||0);}
export function compareVersions(a:string,b:string){const x=parts(a),y=parts(b);for(let i=0;i<Math.max(x.length,y.length,4);i++){const p=x[i]||0,q=y[i]||0;if(p!==q)return p<q?-1:1;}return 0;}
export function updateRequired(installed:string|null|undefined,required:string|null|undefined){return !!required&&(!installed||compareVersions(installed,required)<0);}
