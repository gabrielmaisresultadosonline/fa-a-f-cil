import { deliveredOnline, noticeDue, noticeTargets, safeNoticeLink, type NoticeRow } from "./desktopNotices";

/** Pending gadget notices for one customer; first delivery is recorded so the admin sees who received it and when. */
export async function pendingNotices(userId:string) {
  const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
  const now=new Date();
  const {data:rows,error}=await supabaseAdmin.from("desktop_notices").select("*").or(`expires_at.is.null,expires_at.gt.${now.toISOString()}`).order("created_at",{ascending:true}).limit(50);
  if(error||!rows?.length)return [];
  const mine=(rows as NoticeRow[]).filter(n=>noticeTargets(n,userId));
  if(!mine.length)return [];
  const {data:receipts}=await supabaseAdmin.from("desktop_notice_receipts").select("notice_id,shown_at,closed_at").eq("user_id",userId).in("notice_id",mine.map(n=>n.id));
  const byId=new Map((receipts||[]).map(r=>[r.notice_id,r]));
  const due=mine.filter(n=>noticeDue(n,byId.get(n.id)??null,now.getTime()));
  const fresh=due.filter(n=>!byId.has(n.id));
  if(fresh.length)await supabaseAdmin.from("desktop_notice_receipts").upsert(fresh.map(n=>({notice_id:n.id,user_id:userId,delivered_online:deliveredOnline(n.created_at,now.getTime())})),{onConflict:"notice_id,user_id",ignoreDuplicates:true});
  return due.slice(-5).map(n=>({id:n.id,title:n.title,body:n.body,imageUrl:n.image_url.startsWith("https://")?n.image_url:"",buttonText:n.button_text,buttonUrl:safeNoticeLink(n.button_url),durationSeconds:n.duration_seconds,repeatEachSession:n.repeat_each_session}));
}
export async function recordNoticeEvent(noticeId:string,userId:string,event:"shown"|"closed"|"clicked") {
  const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
  const at=new Date().toISOString();
  const patch=event==="shown"?{shown_at:at}:event==="closed"?{closed_at:at}:{clicked_at:at};
  const {data:n}=await supabaseAdmin.from("desktop_notices").select("id,audience,user_ids").eq("id",noticeId).maybeSingle();
  if(!n||!noticeTargets(n,userId))throw new Error("Aviso não encontrado.");
  await supabaseAdmin.from("desktop_notice_receipts").upsert({notice_id:noticeId,user_id:userId},{onConflict:"notice_id,user_id",ignoreDuplicates:true});
  // Keep the first time of each event.
  await supabaseAdmin.from("desktop_notice_receipts").update(patch).eq("notice_id",noticeId).eq("user_id",userId).is(event==="shown"?"shown_at":event==="closed"?"closed_at":"clicked_at",null);
}
