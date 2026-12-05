import { z } from "zod";

/** Gadget notices shown in the corner of the customer's Windows screen; decisions here are shared by server and tests. */
export type NoticeRow = { id:string; title:string; body:string; image_url:string; button_text:string; button_url:string; duration_seconds:number; audience:string; user_ids:string[]; repeat_each_session:boolean; expires_at:string|null; created_at:string };
export type NoticeReceipt = { shown_at:string|null; closed_at:string|null } | null;

/** Only https links or in-app paths (opened on the customer's localhost) are ever sent to a computer. */
export function safeNoticeLink(raw:string) {
  const v=raw.trim();
  if(!v)return "";
  if(/^\/(?!\/)[\w\-./?=&%#]*$/.test(v))return v;
  try{const u=new URL(v);return u.protocol==="https:"?u.toString():"";}catch{return "";}
}
export function noticeTargets(n:Pick<NoticeRow,"audience"|"user_ids">,userId:string) {
  return n.audience==="all"||n.user_ids.includes(userId);
}
/** "Once" notices return until the gadget confirms it appeared; "each session" ones return until they expire (the PC dedupes per session). */
export function noticeDue(n:Pick<NoticeRow,"expires_at"|"repeat_each_session">,receipt:NoticeReceipt,now=Date.now()) {
  if(n.expires_at&&Date.parse(n.expires_at)<=now)return false;
  if(!receipt)return true;
  return n.repeat_each_session||!receipt.shown_at;
}
/** A computer that picks a notice up within 3 minutes of sending was online; later means it received it after being offline. */
export function deliveredOnline(createdAt:string,now=Date.now()) { return now-Date.parse(createdAt)<3*60*1000; }
export const NOTICE_ONLINE_MS=2*60*1000;

export const noticeInput=z.object({
  title:z.string().trim().min(1).max(80),
  body:z.string().trim().max(400).default(""),
  imageUrl:z.string().trim().max(500).default("").refine(v=>!v||/^https:\/\//.test(v),"A imagem precisa de um endereço https."),
  buttonText:z.string().trim().max(30).default(""),
  buttonUrl:z.string().trim().max(500).default("").refine(v=>!v||!!safeNoticeLink(v),"Use um link https:// ou um caminho do MotionMRO como /aulas."),
  durationSeconds:z.number().int().min(0).max(3600).default(0),
  audience:z.enum(["all","users"]),
  userIds:z.array(z.uuid()).max(500).default([]),
  repeatEachSession:z.boolean().default(false),
  validDays:z.number().int().min(1).max(90).default(7),
}).refine(d=>d.audience==="all"||d.userIds.length>0,{message:"Escolha pelo menos um cliente.",path:["userIds"]});
