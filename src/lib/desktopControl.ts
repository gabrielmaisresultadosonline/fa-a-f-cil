import { desktopAllowed } from './desktopPolicy';
export type ControlLicense = { enabled:boolean; plan_type:string|null; expires_at:string|null; access_status:string; block_reason:string; message:string; message_id:string|null };
export function desktopControl(license:ControlLicense|null, admin=false, now=Date.now()) {
  const allowed=!!license && license.access_status==='active' && desktopAllowed(license.plan_type,license.expires_at,license.enabled,admin,now);
  const fallback=license?.access_status==='paused'?'Sua assinatura foi pausada.':license?.access_status==='cancelled'?'Sua assinatura foi cancelada.':license?.enabled===false?'Seu acesso foi bloqueado pela administração.':'Sua assinatura expirou ou não está ativa.';
  return {allowed,reason:allowed?'':license?.block_reason||fallback,message:license?.message||'',messageId:license?.message_id||null};
}
export function desktopOnline(seen:string|null, now=Date.now()) { return !!seen && now-Date.parse(seen)>=0 && now-Date.parse(seen)<30000; }
