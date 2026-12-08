import { mkdir,readFile,writeFile,rename,stat,rm } from 'node:fs/promises';
import { createReadStream,createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { TutorialStreams } from './tutorial-streams.mjs';
const idPattern=/^[0-9a-f-]{36}$/;
const mp4Pattern=/^[0-9a-f-]{36}\.mp4$/,coverPattern=/^[0-9a-f-]{36}\.(png|jpg|webp)$/;
// Presentation video shown on the site: optional, with its own title, text, cover and visibility.
function validateIntro(intro){
 if(intro===undefined||intro===null)return null;
 if(typeof intro!=='object'||typeof intro.title!=='string'||!intro.title.trim()||intro.title.length>160||typeof intro.published!=='boolean'||!mp4Pattern.test(intro.file||''))throw new Error('Vídeo de apresentação inválido.');
 if(intro.description!==undefined&&(typeof intro.description!=='string'||intro.description.length>600))throw new Error('Descrição da apresentação inválida.');
 if(intro.cover&&!coverPattern.test(intro.cover))throw new Error('Capa inválida.');
 return {title:intro.title.trim(),description:(intro.description||'').trim(),file:intro.file,cover:intro.cover||'',published:intro.published};
}
/** Every catalog entry that owns files, the presentation video included. */
export function tutorialItems(data){return [...data.modules,...data.videos,...(data.intro?[data.intro]:[])];}
export function tutorialVideoFiles(data){return tutorialItems(data).map(i=>i.file).filter(Boolean);}
export function validateTutorialData(data){
 if(!Array.isArray(data.modules)||data.modules.length>100||!Array.isArray(data.videos)||data.videos.length>1000)throw new Error('Catálogo inválido.');
 const ids=new Set();
 for(const item of [...data.modules,...data.videos]){if(!idPattern.test(item.id)||ids.has(item.id)||typeof item.title!=='string'||!item.title.trim()||item.title.length>160||typeof item.published!=='boolean'||!Number.isInteger(item.order)||item.order<0||item.order>10000)throw new Error('Título, ordem ou identificação inválidos.');ids.add(item.id);if(item.cover&&!/^[0-9a-f-]{36}\.(png|jpg|webp)$/.test(item.cover))throw new Error('Capa inválida.');}
 for(const video of data.videos)if(!data.modules.some(m=>m.id===video.moduleId)||!video.file||!/^[0-9a-f-]{36}\.mp4$/.test(video.file))throw new Error('Módulo ou MP4 inválido.');
 return {modules:data.modules.map(({id,title,order,published,cover})=>({id,title:title.trim(),order,published,cover:cover||''})),videos:data.videos.map(({id,title,order,published,cover,moduleId,file})=>({id,title:title.trim(),order,published,cover:cover||'',moduleId,file})),intro:validateIntro(data.intro)};
}
export function publicTutorials(data){const modules=data.modules.filter(m=>m.published).sort((a,b)=>a.order-b.order);return {modules,videos:data.videos.filter(v=>v.published&&modules.some(m=>m.id===v.moduleId)).sort((a,b)=>a.order-b.order),intro:data.intro?.published?data.intro:null};}
export class Tutorials {
 constructor(root){this.dir=join(root,'tutorials');this.chain=Promise.resolve();this.streams=new TutorialStreams(this.dir);}
 /** Adds the conversion state of each video so players know when the multi-quality version is ready. */
 async withStreams(data){return {...data,streams:await this.streams.statuses(tutorialVideoFiles(data))};}
 /** Converts saved videos that have no multi-quality version yet (new uploads and videos from before this feature). */
 /** Admin "Transcodificar todos": converts every catalog video again. */
 async retranscodeAll(){await this.streams.retry(tutorialVideoFiles(await this.read()));}
 async startTranscoding(){await this.streams.ensure(tutorialVideoFiles(await this.read()));}
 async streamHls(req,res,id,rel,admin=false){const data=admin?await this.read():publicTutorials(await this.read());if(!tutorialVideoFiles(data).includes(id+'.mp4'))throw new Error('Vídeo indisponível.');return this.streams.stream(req,res,id,rel);}
 async read(){await mkdir(this.dir,{recursive:true});try{return validateTutorialData(JSON.parse(await readFile(join(this.dir,'catalog.json'),'utf8')));}catch(e){if(e.code==='ENOENT')return {modules:[],videos:[],intro:null};throw e;}}
 async save(input){const data=validateTutorialData(input);const task=this.chain.then(async()=>{for(const item of tutorialItems(data))for(const file of [item.cover,item.file].filter(Boolean))await stat(join(this.dir,file));await mkdir(this.dir,{recursive:true});const tmp=join(this.dir,randomUUID()+'.json');await writeFile(tmp,JSON.stringify(data));await rename(tmp,join(this.dir,'catalog.json'));void this.streams.ensure(tutorialVideoFiles(data)).catch(()=>{});return data;});this.chain=task.catch(()=>{});return task;}
 async upload(req){await mkdir(this.dir,{recursive:true});const type=req.headers['content-type'];const ext=({'video/mp4':'mp4','image/png':'png','image/jpeg':'jpg','image/webp':'webp'})[type];if(!ext)throw new Error('Envie MP4, PNG, JPG ou WebP.');const max=ext==='mp4'?512*1024*1024:8*1024*1024;let size=0,first=Buffer.alloc(0);const name=randomUUID()+'.'+ext,tmp=join(this.dir,name+'.tmp');const guard=new Transform({transform(chunk,enc,cb){size+=chunk.length;if(first.length<12)first=Buffer.concat([first,chunk]).subarray(0,12);cb(size>max?new Error('Arquivo acima do limite permitido.'):null,chunk);}});try{await pipeline(req,guard,createWriteStream(tmp,{flags:'wx'}));const valid=ext==='mp4'?first.subarray(4,8).toString()==='ftyp':ext==='png'?first.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):ext==='jpg'?first[0]===255&&first[1]===216:first.subarray(0,4).toString()==='RIFF'&&first.subarray(8,12).toString()==='WEBP';if(!valid)throw new Error('O conteúdo do arquivo não corresponde ao formato.');await rename(tmp,join(this.dir,name));return {file:name,bytes:size};}catch(e){await rm(tmp,{force:true});throw e;}}
 async stream(req,res,file,admin=false){if(!/^[0-9a-f-]{36}\.(mp4|png|jpg|webp)$/.test(file))throw new Error('Arquivo inválido.');const data=admin?await this.read():publicTutorials(await this.read());if(!tutorialItems(data).some(i=>i.cover===file||i.file===file))throw new Error('Vídeo indisponível.');const path=join(this.dir,file),info=await stat(path),type=file.endsWith('.mp4')?'video/mp4':file.endsWith('.jpg')?'image/jpeg':file.endsWith('.png')?'image/png':'image/webp';let start=0,end=info.size-1,status=200;const range=req.headers.range;if(range){const m=/^bytes=(\d*)-(\d*)$/.exec(range);if(!m||(!m[1]&&!m[2])){res.writeHead(416,{'Content-Range':`bytes */${info.size}`});return res.end();}if(!m[1])start=Math.max(0,info.size-Number(m[2]));else{start=Number(m[1]);if(m[2])end=Math.min(end,Number(m[2]));}if(start>end||start>=info.size){res.writeHead(416,{'Content-Range':`bytes */${info.size}`});return res.end();}status=206;}res.writeHead(status,{'Content-Type':type,'Content-Length':end-start+1,'Accept-Ranges':'bytes','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...(status===206?{'Content-Range':`bytes ${start}-${end}/${info.size}`}:{})});if(req.method==='HEAD')return res.end();await pipeline(createReadStream(path,{start,end}),res);}
}
