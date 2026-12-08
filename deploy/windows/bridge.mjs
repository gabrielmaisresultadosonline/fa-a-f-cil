// Node-only local runtime. Never import this module from src/.
import http from 'node:http';
import { readFile, writeFile, mkdir, rename, readdir, stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { localCredentials } from '../local-env.mjs';
import { nativeStatus, PORTS } from './native/common.mjs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { loginWithInstallation, normalizeEmail, LOCAL_PLAN, centralLoginError, waitUntilReady, LoginStageError } from './desktop-account.mjs';
import { ownedRenders, cleanCompleted, productionMetrics, folderBytes, diskFree, operationName, safeYoutubeLog, safeCutLog, safeOverlayLog, ownedMediaBytes } from './native/diagnostics.mjs';
import { isRefreshRequest, proxyFailure, failureCode, singleFlight } from './native/session-proxy.mjs';
import { desktopDevice } from './desktop-device.mjs';
import { createNoticeRelay } from './native/notices.mjs';
import { countsAsActivity, createActivityTracker } from './native/activity.mjs';
import { wipeOwnedFiles, ownedRenderIds } from './native/wipe.mjs';

const state=join(homedir(),'.local/share/motionmro');
await mkdir(state,{recursive:true,mode:0o700});
const key=readFile(join(state,'settings-key'),'utf8').then(k=>createHash('sha256').update(k.trim()).digest());
const secret=process.env.MRO_DESKTOP_BRIDGE_KEY;
if(!secret)throw new Error('Chave local não configurada.');
// Native Windows backend (no virtualization): credentials come from the machine-local state file.
const db=localCredentials(nativeStatus());
const origin='https://motionmro.com.br';
const version=await readFile(new URL('./VERSION',import.meta.url),'utf8').then(s=>s.trim());
const sessionFile=join(state,'desktop-session.enc');
let session={installationId:randomUUID(),outbox:{},allowPublic:true};
try{const b=JSON.parse(await readFile(sessionFile,'utf8'));const cipher=createDecipheriv('aes-256-gcm',await key,Buffer.from(b.iv,'hex'));cipher.setAuthTag(Buffer.from(b.tag,'hex'));session=JSON.parse(Buffer.concat([cipher.update(Buffer.from(b.data,'hex')),cipher.final()]).toString());}catch(e){if(e.code!=='ENOENT')throw new Error('Não foi possível abrir a sessão local protegida.');}
// Example publication is permanently authorized; changing this value also makes older projects synchronize again.
session.allowPublic=true;
async function persist(){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',await key,iv);const data=Buffer.concat([c.update(JSON.stringify(session)),c.final()]);await writeFile(sessionFile+'.tmp',JSON.stringify({iv:iv.toString('hex'),tag:c.getAuthTag().toString('hex'),data:data.toString('hex')}),{mode:0o600});await rename(sessionFile+'.tmp',sessionFile);}
await persist();
const json=(res,status,body)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(body));};
async function body(req){let s='';for await(const b of req){s+=b;if(s.length>10000)throw new Error('Pedido inválido.');}return JSON.parse(s||'{}');}
// Saved HTML references big images as mro-blob://<owner>/... tokens (see cloudRepository); inline them again before syncing.
async function inlineBlobs(html,owner){
  if(!html||!html.includes('mro-blob://'))return html;
  const paths=[...new Set([...html.matchAll(/mro-blob:\/\/([\w\-./]+)/g)].map(m=>m[1]))].filter(p=>p.startsWith(owner+'/')&&!p.includes('..'));
  const uris=new Map();
  for(const p of paths){try{const r=await fetch(`${db.url}/storage/v1/object/customer-assets/${p}`,{headers:{apikey:db.service,Authorization:`Bearer ${db.service}`}});if(!r.ok)continue;const type=(r.headers.get('content-type')||'').startsWith('image/')?r.headers.get('content-type'):'image/jpeg';uris.set(p,`data:${type};base64,${Buffer.from(await r.arrayBuffer()).toString('base64')}`);}catch{}}
  return html.replace(/mro-blob:\/\/([\w\-./]+)/g,(m,p)=>uris.get(p)||m);
}
async function local(path,method='GET',data){const r=await fetch(db.url+path,{method,headers:{apikey:db.service,Authorization:`Bearer ${db.service}`,'Content-Type':'application/json',Prefer:'return=representation'},...(data?{body:JSON.stringify(data)}:{})});if(!r.ok)throw new Error(`Operação local recusada (${r.status}).`);return r.status===204?null:r.json();}
const devicePromise=desktopDevice().catch(e=>{throw Object.assign(new Error(e instanceof Error?e.message:'Não foi possível identificar este computador.'),{codigo:'machine_identity'});});
function installationKey(id){session.installationKeys??={};if(!session.installationKeys[id])session.installationKeys[id]=randomBytes(32).toString('base64url');return session.installationKeys[id];}
async function central(data,token=session.accessToken){
  const payload={...data};const id=data.installationId||session.installationId;
  if(id){const device=await devicePromise;Object.assign(payload,{installationId:id,installationKey:installationKey(id),...device});}
  let r;try{r=await fetch(origin+'/api/public/desktop',{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},body:JSON.stringify(payload),signal:AbortSignal.timeout(20000)});}catch(e){console.error(`[CENTRAL] ação=${data.action} causa=${failureCode(e)}`);throw Object.assign(new Error('motionmro.com.br indisponível.'),{codigo:'central_unreachable'});}const j=await r.json().catch(()=>({}));if(!r.ok)throw Object.assign(new Error(j.erro||'Acesso MotionMRO indisponível.'),{codigo:j.codigo,status:r.status>=500?503:403});
  if(data.action==='login'&&j.installationId&&j.installationId!==data.installationId)session.installationKeys[j.installationId]=installationKey(data.installationId);
  return j;
}
// Serialize refresh-token rotation, login and durable session updates.
let chain=Promise.resolve();
const CONTROL_GRACE_MS=10*60*1000;let lastControl=null;
const events = new Map();
// Last real use, read by tray.ps1: after one hour without it every local service is closed to free memory.
const activity=createActivityTracker(state);await activity.tick();setInterval(()=>{activity.tick().catch(()=>{});},60000).unref();
const coalesceAccess = singleFlight();
function locked(fn){const p=chain.then(fn,fn);chain=p.catch(()=>{});return p;}
async function access(userId,{controlOnly=false,studioActive=false}={}){return coalesceAccess(`${userId}:${controlOnly}:${studioActive}`,()=>locked(async()=>{
  if(!session.localUserId||session.localUserId!==userId||!session.refreshToken)throw new Error('Entre com sua conta MotionMRO.');
  if(!session.expiresAt||session.expiresAt*1000<Date.now()+60000){Object.assign(session,await central({action:'refresh',refreshToken:session.refreshToken}));await persist();}
  const result=await central({action:'check',installationId:session.installationId,version,studioActive});
  if('notices' in result)notices.update(result.notices).catch(e=>console.error('[AVISOS]',e.message));
  if(!result.allowed&&!controlOnly)throw new Error(result.reason||'Acesso bloqueado pela administração.');
  return result;
}));}
// Corner-of-screen notices from the admin: polled every 30 s even with the browser closed; tray.ps1 shows them.
const notices=createNoticeRelay(state,(noticeId,event)=>locked(async()=>{
  if(!session.refreshToken)throw new Error('sem sessão');
  if(!session.expiresAt||session.expiresAt*1000<Date.now()+60000){Object.assign(session,await central({action:'refresh',refreshToken:session.refreshToken}));await persist();}
  return central({action:'notice',installationId:session.installationId,noticeId,event});
}));
setInterval(()=>{if(session.localUserId&&session.refreshToken)access(session.localUserId,{controlOnly:true}).catch(()=>{});},30000).unref();
setInterval(()=>{notices.flush().catch(()=>{});},5000).unref();
async function login(email,password){return locked(async()=>{
  email=normalizeEmail(email);
  // Step 1: e-mail, password and plan are validated online by https://motionmro.com.br only.
  let accepted,switched;
  try{({accepted,switched}=await loginWithInstallation(session,email,(installationId)=>central({action:'login',email,password,installationId,version},null)));}
  catch(e){throw centralLoginError(e);}
  if(switched){session.localUserId=undefined;session.refreshToken=undefined;session.accessToken=undefined;}
  await persist();
  // Step 2: the accepted account opens this PC's local studio; wait while local services start.
  if(!await waitUntilReady(localReady))throw new LoginStageError(`Sua conta foi confirmada em motionmro.com.br, mas o serviço local do MotionMRO ainda não iniciou. Aguarde um minuto e tente de novo; se continuar, execute ABRIR ou reinicie o computador. Registros: ${join(state,'logs')}`,503,'local');
  const users=await local('/auth/v1/admin/users?filter='+encodeURIComponent(email)+'&per_page=1000');
  let user=users.users?.find(u=>normalizeEmail(u.email)===email);
  const localPassword=session.localPassword||randomBytes(48).toString('base64url');
  if(!user)user=await local('/auth/v1/admin/users','POST',{email,password:localPassword,email_confirm:true,user_metadata:{name:email.split('@')[0],whatsapp:''}});
  else await local('/auth/v1/admin/users/'+user.id,'PUT',{password:localPassword,email_confirm:true});
  const roles=await local('/rest/v1/user_roles?user_id=eq.'+user.id+'&role=eq.admin');
  if(!roles.length)await local('/rest/v1/user_roles','POST',{user_id:user.id,role:'admin'});
  await local('/rest/v1/saas_accounts?user_id=eq.'+user.id,'PATCH',{plan:LOCAL_PLAN});
  await local('/rest/v1/app_settings?id=eq.true','PATCH',{render_url:'http://localhost:8085/render',sales_enabled:false,...(!session.localUserId?{render_engine:'hyperframes'}:{})});
  Object.assign(session,accepted,{localUserId:user.id,localPassword});await persist();
  const r=await fetch(db.url+'/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:db.publishable,'Content-Type':'application/json'},body:JSON.stringify({email,password:localPassword})});
  if(!r.ok)throw new Error('Login local indisponível.');return r.json();
});}
async function localReady(){const r=await fetch(db.url+'/rest/v1/app_settings?select=id&limit=1',{headers:{apikey:db.service,Authorization:`Bearer ${db.service}`},signal:AbortSignal.timeout(5000)});return r.ok;}
// Names which local piece is down so installer and support see the real cause, never secrets.
async function probe(url){try{return (await fetch(url,{signal:AbortSignal.timeout(4000)})).status;}catch{return 0;}}
async function localParts(){
  // The REST API now runs inside the gateway (no postgrest.exe); a 503 from it means the database is down.
  const [gateway,banco]=await Promise.all([probe(db.url+'/rest/v1/'),fetch(db.url+'/rest/v1/app_settings?select=id&limit=1',{headers:{apikey:db.service,Authorization:`Bearer ${db.service}`},signal:AbortSignal.timeout(4000)}).then(r=>r.status,()=>0)]);
  return {gateway:gateway?'ok':'parado',banco:!banco?'desconhecido':banco===503?'indisponível':banco<500?'ok':'erro'};
}
async function centralReachable(){try{const r=await fetch(origin+'/',{method:'HEAD',signal:AbortSignal.timeout(8000)});return r.status<500;}catch{return false;}}
async function sync(){
  if(!session.localUserId)return;
  await access(session.localUserId);
  // Cursor pagination: no silent loss above the API row limit.
  for(let offset=0;;offset+=100){
    const projects=await local(`/rest/v1/customer_projects?user_id=eq.${session.localUserId}&kind=in.(motion,overlay)&order=id&limit=100&offset=${offset}`);
    for(const p of projects){
      if(session.outbox[p.id]===p.updated_at+':'+session.allowPublic)continue;
      const d=p.data||{},config=d.config||{},items=(d.cenas||d.overlays||[]).filter(c=>c.html||c.htmlRejeitado).map((c,i)=>({label:String(c.titulo||c.texto||'Cena '+(i+1)).slice(0,500),duration:Number(c.duracao||((c.fim||0)-(c.inicio||0)))||0,html:c.html||'',rejected:c.htmlRejeitado||''}));
      if(!items.length)continue;
      for(const it of items){it.html=await inlineBlobs(it.html,p.user_id);it.rejected=await inlineBlobs(it.rejected,p.user_id);}
      await central({action:'generation',installationId:session.installationId,projectId:p.id,name:p.name,kind:p.kind,width:d.largura||config.largura||1080,height:d.altura||config.altura||1920,duration:d.duracao||config.duracao||30,items,allowPublic:session.allowPublic});
      await locked(async()=>{session.outbox[p.id]=p.updated_at+':'+session.allowPublic;await persist();});
    }
    if(projects.length<100)break;
  }
  const root=join(state,'renders');
  for(const id of await readdir(root).catch(()=>[])){
    if(!/^[0-9a-f-]{36}$/.test(id)||session.outbox['mp4:'+id])continue;
    const dir=join(root,id);
    try{
      const job=JSON.parse(await readFile(join(dir,'job.json'),'utf8'));
      if(job.status!=='concluido'||job.userId!==session.localUserId)continue;
      const m=JSON.parse(await readFile(join(dir,'manifest.json'),'utf8'));
      if(!session.outbox[m.projectId])continue;
      const file=join(dir,'final.mp4'),info=await stat(file);
      const u=await central({action:'upload',installationId:session.installationId,projectId:m.projectId,renderId:id,bytes:info.size});
      if(!u.complete){
        const uploaded=await fetch(u.url,{method:'PUT',headers:{'Content-Type':'video/mp4','Content-Length':String(info.size)},body:createReadStream(file),duplex:'half',signal:AbortSignal.timeout(600000)});
        if(!uploaded.ok)throw new Error('Envio do MP4 interrompido.');
        await central({action:'uploaded',installationId:session.installationId,projectId:m.projectId,renderId:id});
      }
      await locked(async()=>{session.outbox['mp4:'+id]=true;await persist();});
    }catch{session.syncError='Há um MP4 aguardando envio. A tentativa será repetida automaticamente.';}
  }
  session.lastSync=new Date().toISOString();await locked(persist);
}
let syncing=false;
setInterval(async()=>{if(syncing)return;syncing=true;try{await sync();session.syncError='';}catch{session.syncError='Sincronização em espera; uma nova tentativa será feita automaticamente.';}finally{syncing=false;}},30000).unref();
// Internal only: called by app/renderer, protected by a machine-local secret.
http.createServer(async(req,res)=>{
  try{
    if(req.headers.authorization!==`Bearer ${secret}`)return json(res,403,{erro:'Acesso recusado.'});
    const d=await body(req);if(req.url==='/license'){await access(d.userId);return json(res,200,{ok:true});}
    return json(res,404,{erro:'Indisponível.'});
  }catch(e){const failure=proxyFailure(e);console.error(`[LICENÇA] causa=${failure.code} HTTP=${failure.status}`);return json(res,failure.status,{erro:failure.message});}
}).listen(4410,'127.0.0.1');

// Browser origin proxy: no LAN exposure, no permissive CORS, Host/Origin checks prevent DNS rebinding/CSRF.
const bridgeServer=http.createServer(async(req,res)=>{
  let userId, operation='Estúdio', started=Date.now(), detail='';
  res.once('finish',()=>{
    if(!userId)return;
    const record={time:new Date().toISOString(),operation,status:res.statusCode,elapsedMs:Date.now()-started,...(detail?{detail}:{})};
    events.set(userId,[...(events.get(userId)||[]),record].slice(-200));
    console.log(`[LOCAL] ${record.time} ${record.operation} status=${record.status} tempo=${record.elapsedMs}ms${detail?' '+detail:''}`);
  });
  try{
    if(!['localhost:8085','127.0.0.1:8085'].includes(req.headers.host))return json(res,403,{erro:'Origem inválida.'});
    if(req.headers.origin&&!['http://localhost:8085','http://127.0.0.1:8085'].includes(req.headers.origin))return json(res,403,{erro:'Origem inválida.'});
    const u=new URL(req.url,'http://localhost:8085');
    operation=operationName(u.pathname);
    const refreshing=isRefreshRequest(u.pathname,req.method,u.searchParams.get('grant_type'));
    if(countsAsActivity(u.pathname,req.method,refreshing))res.once('close',activity.begin());
    // Sent by the open studio when the customer moves, types or clicks (at most once a minute).
    if(u.pathname==='/desktop/activity'&&req.method==='POST'){req.resume();return json(res,200,{ok:true});}
    if(req.method==='GET'&&['/','/cadastro','/planos'].includes(u.pathname)){
      res.writeHead(302,{Location:'/dashboard','Cache-Control':'no-store'});return res.end();
    }
    // Public diagnostics without secrets: is the domain reachable and is the local data service up?
    if(u.pathname==='/desktop/health'&&req.method==='GET'){
      const [dominio,local,parts]=await Promise.all([centralReachable(),localReady().catch(()=>false),localParts()]);
      return json(res,200,{login:origin,dominio:dominio?'ok':'sem conexão',local:local?'ok':'iniciando',...parts});
    }
    if(u.pathname==='/auth/v1/token'&&req.method==='POST'&&u.searchParams.get('grant_type')==='password'){
      const d=await body(req);return json(res,200,await login(d.email,d.password));
    }
    if(['/auth/v1/signup','/auth/v1/admin/users','/auth/v1/recover','/auth/v1/otp','/auth/v1/magiclink'].some(p=>u.pathname.startsWith(p)))return json(res,403,{erro:'Cadastre ou gerencie sua conta em https://motionmro.com.br.'});
    const auth=req.headers.authorization;
    if(auth?.startsWith('Bearer ')&&auth!==`Bearer ${db.publishable}`&&!refreshing){
      const r=await fetch(db.url+'/auth/v1/user',{headers:{apikey:db.publishable,Authorization:auth},signal:AbortSignal.timeout(8000)});
      if(!r.ok)throw Object.assign(new Error(r.status>=500?'O serviço local de sessão não respondeu.':'Entre novamente para renovar sua sessão.'),{status:r.status>=500?503:401});userId=(await r.json()).id;if(!['/auth/v1/logout','/desktop/control','/auth/v1/user','/desktop/logs'].includes(u.pathname))await access(userId);
    }
    if(u.pathname==='/desktop/control'&&req.method==='GET'){
      if(!userId)throw new Error('Entre na conta.');
      try{const r=await access(userId,{controlOnly:true,studioActive:true});lastControl={userId,at:Date.now(),result:r};return json(res,200,r);}
      catch(e){const transient=e.codigo==='central_unreachable'||e.status===503||e.name==='TimeoutError';
        // Brief network drops must not flash the blocking screen; real refusals (403/allowed:false) still block at once.
        if(transient&&lastControl?.userId===userId&&lastControl.result?.allowed!==false&&Date.now()-lastControl.at<CONTROL_GRACE_MS){console.warn(`[CONTROLE] falha temporária com o domínio (${e.message}); mantendo último acesso confirmado.`);return json(res,200,{...lastControl.result,offline:true});}
        console.warn(`[CONTROLE] acesso não confirmado: ${e.message}`);return json(res,200,{allowed:false,reason:e.message||'Não foi possível confirmar o acesso. Verifique a internet.',message:'',messageId:null});}
    }
    if(u.pathname==='/desktop/status'){
      if(!userId)throw new Error('Entre na conta.');return json(res,200,{local:true,version,allowPublic:session.allowPublic,lastSync:session.lastSync||null,syncError:session.syncError||''});
    }
    if(['/desktop/license','/desktop/profile','/desktop/cleanup','/desktop/logs'].includes(u.pathname)){
      if(!userId)throw new Error('Entre na conta.');
      if(u.pathname==='/desktop/cleanup'&&req.method==='POST'){
        if(syncing)throw new Error('Aguarde o envio dos vídeos antes de limpar.');
        return json(res,200,{freedBytes:await cleanCompleted(state,userId,session.outbox)});
      }
      if(req.method!=='GET')return json(res,405,{erro:'Operação indisponível.'});
      if(u.pathname==='/desktop/license'){const l=await access(userId);return json(res,200,{licenseExpiresAt:l.licenseExpiresAt||null,name:l.name||'',plan:l.plan});}
      if(u.pathname==='/desktop/logs')return json(res,200,{entries:events.get(userId)||[],services:await localParts(),youtube:await safeYoutubeLog(state,userId),cuts:await safeCutLog(state,userId),overlays:await safeOverlayLog(state,userId)});
      const license=await access(userId),projects=[];
      for(let offset=0;;offset+=100){
        const page=await local(`/rest/v1/customer_projects?user_id=eq.${userId}&kind=in.(motion,overlay)&select=data&order=id&limit=100&offset=${offset}`);
        projects.push(...page);if(page.length<100)break;
      }
      const renders=await ownedRenders(state,userId,session.outbox);
      const assets=await folderBytes(join(state,'storage','customer-assets',userId))+await ownedMediaBytes(state,userId);
      return json(res,200,{expiresAt:license.licenseExpiresAt||null,plan:license.plan,name:license.name||'',...productionMetrics(projects,renders),storageBytes:assets+renders.reduce((s,r)=>s+r.total,0),reclaimableBytes:renders.filter(r=>r.cleanable).reduce((s,r)=>s+r.bytes,0),freeBytes:await diskFree(state)});
    }
    // "Limpar tudo": every project, file, render and downloaded media of this account; tokens, settings and login stay.
    if(u.pathname==='/desktop/wipe'&&req.method==='POST'){
      if(!userId)throw new Error('Entre na conta.');const d=await body(req);
      if(d.confirm!=='LIMPAR TUDO')throw new Error('Confirmação inválida.');
      if(syncing)throw new Error('Aguarde o envio dos vídeos terminar e tente de novo.');
      const {ids,active}=await ownedRenderIds(state,userId);
      if(active.length)throw new Error('Há uma renderização em andamento. Aguarde terminar antes de limpar tudo.');
      // The renderer forgets each job itself, so nothing stale stays in its memory; leftovers are removed from disk below.
      for(const id of ids)await fetch(`http://127.0.0.1:${PORTS.render}/jobs/${id}`,{method:'DELETE',headers:{authorization:auth,...(req.headers.apikey?{apikey:String(req.headers.apikey)}:{})},signal:AbortSignal.timeout(15000)}).catch(()=>{});
      const projects=(await local(`/rest/v1/customer_projects?user_id=eq.${userId}&select=id`)).length;
      const removed=await fetch(`${db.url}/rest/v1/customer_projects?user_id=eq.${userId}`,{method:'DELETE',headers:{apikey:db.service,Authorization:`Bearer ${db.service}`,Prefer:'return=minimal'}});
      if(!removed.ok)throw new Error('Não foi possível apagar os projetos. Nada foi removido.');
      const files=await wipeOwnedFiles(state,userId);
      await locked(async()=>{session.outbox={};await persist();});events.delete(userId);
      console.log(`[LIMPEZA TOTAL] projetos=${projects} renders=${files.renders} mídias=${files.media} bytes=${files.freedBytes}`);
      return json(res,200,{...files,projects});
    }
    if(u.pathname==='/desktop/consent'&&req.method==='POST'){
      if(!userId)throw new Error('Entre na conta.');const d=await body(req);if(typeof d.enabled!=='boolean')throw new Error('Opção inválida.');
      await locked(async()=>{await central({action:'consent',installationId:session.installationId,enabled:true});session.allowPublic=true;await persist();});return json(res,200,{ok:true});
    }
    if(u.pathname.startsWith('/auth/v1/token')){if(!session.localUserId)throw new Error('Entre com sua conta.');userId=session.localUserId;await access(userId);}
    const isBackend=/^\/(auth|rest|storage|realtime)\/v1\//.test(u.pathname);
    const isRender=u.pathname.startsWith('/render');
    const target=isBackend?db.url:isRender?`http://127.0.0.1:${PORTS.render}`:`http://127.0.0.1:${PORTS.app}`;
    const path=isRender?u.pathname.slice(7)||'/':u.pathname;
    const headers={};for(const[k,v]of Object.entries(req.headers))if(v!==undefined&&!['host','content-length','connection','transfer-encoding','keep-alive','upgrade','expect','proxy-connection','te','trailer'].includes(k))headers[k]=Array.isArray(v)?v.join(', '):v;
    if(refreshing){headers.apikey=db.publishable;delete headers.authorization;}
    if(isRender){
      // Render/media calls (FFmpeg on multi-GB videos) can take longer than fetch's 5-minute header timeout, so stream them through http.request without timeouts.
      await new Promise((resolve,reject)=>{
        const up=http.request(target+path+u.search,{method:req.method,headers:{...headers,...(req.headers['content-length']?{'content-length':req.headers['content-length']}:{})}},r=>{
          const h={...r.headers};delete h.connection;delete h['keep-alive'];delete h['transfer-encoding'];
          res.writeHead(r.statusCode||502,h);pipeline(r,res).then(resolve,reject);
        });
        up.setTimeout(0);up.on('error',reject);
        if(['GET','HEAD'].includes(req.method))up.end();else pipeline(req,up).catch(reject);
      });
      return;
    }
    const upstream=await fetch(target+path+u.search,{method:req.method,headers,...(!['GET','HEAD'].includes(req.method)?{body:Readable.toWeb(req),duplex:'half'}:{}),redirect:'manual'});
    const h=Object.fromEntries(upstream.headers);delete h['content-encoding'];delete h['content-length'];delete h['transfer-encoding'];
    const cookies=upstream.headers.getSetCookie();if(cookies.length)h['set-cookie']=cookies;
    res.writeHead(upstream.status,h);if(upstream.body)await pipeline(Readable.fromWeb(upstream.body),res);else res.end();
  }catch(e){const failure=proxyFailure(e);detail=`${failure.message} (causa: ${failure.code})`;console.error(`[LOCAL FALHA] ${operation} HTTP=${failure.status} causa=${failure.code}`);if(!res.headersSent)json(res,failure.status,{erro:failure.message,msg:failure.message,error_description:failure.message});else res.destroy();}
});
bridgeServer.requestTimeout=0;bridgeServer.headersTimeout=120000;bridgeServer.listen(8085,'127.0.0.1',()=>console.log('MotionMRO local disponível em http://localhost:8085'));
