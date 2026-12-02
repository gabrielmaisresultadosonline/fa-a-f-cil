import { readFile } from "node:fs/promises";
import { join } from "node:path";
export async function authenticate(req) {
  const url=process.env.AUTH_URL, key=process.env.AUTH_PUBLISHABLE_KEY;
  if(!url||!key)throw new Error("Configure AUTH_URL e AUTH_PUBLISHABLE_KEY antes de usar o servidor.");
  const bearer=req.headers.authorization;
  if(typeof bearer!=="string"||!bearer.startsWith("Bearer "))throw new Error("Entre na sua conta para acessar o servidor.");
  const response=await fetch(`${url.replace(/\/+$/,"")}/auth/v1/user`,{headers:{apikey:key,Authorization:bearer},signal:AbortSignal.timeout(8000)});
  if(!response.ok)throw Object.assign(new Error(response.status>=500?"Serviço local de sessão indisponível.":"Sessão inválida ou expirada."),{status:response.status>=500?503:401});
  const user=await response.json();if(!user.id)throw new Error("Sessão inválida.");
  await assertDesktopLicense(user.id);
  return {id:user.id,bearer};
}
export async function assertDesktopLicense(userId) {
  if(process.env.MRO_DEPLOYMENT_MODE!=="desktop")return;
  if(!process.env.MRO_DESKTOP_BRIDGE_KEY)throw new Error("Instalação local incompleta.");
  const r=await fetch("http://127.0.0.1:4410/license",{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${process.env.MRO_DESKTOP_BRIDGE_KEY}`},body:JSON.stringify({userId}),signal:AbortSignal.timeout(45000)});
  if(!r.ok){const result=await r.json().catch(()=>({}));throw Object.assign(new Error(result.erro||"Acesso local não confirmado. Verifique a internet e seu plano MotionMRO."),{status:r.status>=500?503:403});}
}
/** Customer installer download: own license must be enabled, active and unexpired (admins always pass). */
export async function assertActivePlan(user) {
  try{await assertAdministrator(user);return;}catch{}
  const r=await fetch(`${process.env.AUTH_URL}/rest/v1/desktop_licenses?user_id=eq.${user.id}&select=enabled,access_status,plan_type,expires_at&limit=1`,{headers:{apikey:process.env.AUTH_PUBLISHABLE_KEY,Authorization:user.bearer},signal:AbortSignal.timeout(8000)});
  const row=r.ok?(await r.json())[0]:null;
  const ok=row&&row.enabled&&(row.access_status??'active')==='active'&&(row.plan_type==='vitalicio'||(['mensal','trimestral','semestral','anual'].includes(row.plan_type)&&row.expires_at&&Date.parse(row.expires_at)>Date.now()));
  if(!ok)throw new Error('Seu plano ainda não está ativo.');
}
export async function assertAdministrator(user) {
  const response = await fetch(`${process.env.AUTH_URL}/rest/v1/rpc/has_role`, {
    method: 'POST', headers: { apikey: process.env.AUTH_PUBLISHABLE_KEY, Authorization: user.bearer, 'Content-Type': 'application/json' },
    body: JSON.stringify({ _user_id: user.id, _role: 'admin' }), signal: AbortSignal.timeout(8000),
  });
  if (!response.ok || await response.json() !== true) throw new Error('Acesso restrito à administração.');
}
export async function ownedCloudRow(user,table,id) {
  if(!/^[0-9a-f-]{36}$/i.test(id))throw new Error("Identificador inválido.");
  const response=await fetch(`${process.env.AUTH_URL}/rest/v1/${table}?id=eq.${id}&user_id=eq.${user.id}&select=*&limit=1`,{headers:{apikey:process.env.AUTH_PUBLISHABLE_KEY,Authorization:user.bearer},signal:AbortSignal.timeout(8000)});
  if(!response.ok)throw new Error("Não foi possível verificar a propriedade do pedido.");
  const rows=await response.json();if(!rows[0])throw new Error("Arquivo não pertence à sua conta.");return rows[0];
}
export function assertOwner(owner,user) {if(!owner||owner!==user.id)throw new Error("Arquivo não pertence à sua conta.");}
export async function assertMediaOwner(root,id,user) {const data=JSON.parse(await readFile(join(root,id,"owner.json"),"utf8"));assertOwner(data.user_id,user);}
export function retentionExpired(job,now=Date.now()) {return job.status==="concluido" && Number.isFinite(job.fim) && now>=job.fim+172800000;}
export async function authorizedGeneration(user,projectId) {
  const response=await fetch(`${process.env.AUTH_URL}/rest/v1/generations?project_id=eq.${projectId}&user_id=eq.${user.id}&status=eq.complete&select=id&limit=1`,{headers:{apikey:process.env.AUTH_PUBLISHABLE_KEY,Authorization:user.bearer},signal:AbortSignal.timeout(8000)});
  if(!response.ok||!(await response.json())[0])throw new Error("Este projeto não tem uma produção concluída e autorizada.");
}