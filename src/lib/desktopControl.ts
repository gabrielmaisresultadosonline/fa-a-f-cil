import { desktopAllowed } from './desktopPolicy';
export type ControlLicense = { enabled:boolean; plan_type:string|null; expires_at:string|null; access_status:string; block_reason:string; message:string; message_id:string|null; trial_code_id?:string|null; trial_code?:{enabled:boolean;blocked_message:string}|null };
export const TRIAL_CODE_BLOCKED='Seu teste grátis foi encerrado. Para continuar usando o MotionMRO, adquira um plano.';
export function desktopControl(license:ControlLicense|null, admin=false, now=Date.now()) {
  // A promotional trial ends for everyone the moment its code is disabled, with the admin's message.
  if(!admin&&license?.trial_code_id&&license.trial_code&&!license.trial_code.enabled)return {allowed:false,reason:license.trial_code.blocked_message||TRIAL_CODE_BLOCKED,message:license.message||'',messageId:license.message_id||null};
  const allowed=!!license && license.access_status==='active' && desktopAllowed(license.plan_type,license.expires_at,license.enabled,admin,now);
  const fallback=license?.access_status==='paused'?'Sua assinatura foi pausada.':license?.access_status==='cancelled'?'Sua assinatura foi cancelada.':license?.enabled===false?'Seu acesso foi bloqueado pela administração.':'Sua assinatura expirou ou não está ativa.';
  return {allowed,reason:allowed?'':license?.block_reason||fallback,message:license?.message||'',messageId:license?.message_id||null};
}
export function desktopOnline(seen:string|null, now=Date.now()) { return !!seen && now-Date.parse(seen)>=0 && now-Date.parse(seen)<30000; }
