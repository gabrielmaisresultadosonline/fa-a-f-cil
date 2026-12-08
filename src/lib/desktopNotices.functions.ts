import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader, getRequestUrl } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { noticeInput, noticeTargets, NOTICE_ONLINE_MS, type NoticeRow } from "./desktopNotices";

async function assertAdmin(context:{supabase:any;userId:string}) {
  const {data,error}=await context.supabase.rpc("has_role",{_user_id:context.userId,_role:"admin"});
  if(error||data!==true)throw new Error("Acesso exclusivo da administração.");
  if(process.env['MRO_DEPLOYMENT_MODE']==="desktop")throw new Error("Gerencie avisos e códigos no domínio principal.");
}

type NoticeRowOut={id:string;name:string;email:string;lastSeen:string|null;lastLogin:string|null;machine:string;os:string;ip:string|null;version:string;online:boolean;deliveredAt:string|null;deliveredOnline:boolean|null;shownAt:string|null;closedAt:string|null;clickedAt:string|null};
/** Admin: gadget notices, who received/saw them, connected customers and promotional codes. */
export const noticesAdmin=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(z.discriminatedUnion("action",[
  z.object({action:z.literal("read")}),
  z.object({action:z.literal("send"),notice:noticeInput}),
  z.object({action:z.literal("delete"),id:z.uuid()}),
  z.object({action:z.literal("codeCreate"),code:z.string().trim().min(4).max(40).regex(/^[A-Za-z0-9_-]+$/,"Use letras, números, - ou _."),days:z.number().int().min(1).max(365),message:z.string().trim().max(500).default("")}),
  z.object({action:z.literal("signupTrial"),enabled:z.boolean()}),
  z.object({action:z.literal("codeUpdate"),id:z.uuid(),enabled:z.boolean().optional(),days:z.number().int().min(1).max(365).optional(),message:z.string().trim().max(500).optional()}),
])).handler(async({data,context})=>{
  await assertAdmin(context);
  const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
  if(data.action==="send"){
    const n=data.notice;
    const {error}=await supabaseAdmin.from("desktop_notices").insert({title:n.title,body:n.body,image_url:n.imageUrl,button_text:n.buttonText,button_url:n.buttonUrl,duration_seconds:n.durationSeconds,audience:n.audience,user_ids:n.audience==="users"?n.userIds:[],repeat_each_session:n.repeatEachSession,expires_at:new Date(Date.now()+n.validDays*86400000).toISOString()});
    if(error)throw new Error("Não foi possível enviar o aviso.");
  }
  if(data.action==="delete"){const {error}=await supabaseAdmin.from("desktop_notices").delete().eq("id",data.id);if(error)throw new Error("Não foi possível apagar o aviso.");}
  if(data.action==="codeCreate"){
    const {error}=await supabaseAdmin.from("trial_codes").insert({code:data.code.toUpperCase(),trial_days:data.days,blocked_message:data.message});
    if(error)throw new Error("Código já existe ou não pôde ser criado.");
  }
  if(data.action==="codeUpdate"){
    const patch={...(data.enabled!==undefined?{enabled:data.enabled}:{}),...(data.days!==undefined?{trial_days:data.days}:{}),...(data.message!==undefined?{blocked_message:data.message}:{})};
    const {error}=await supabaseAdmin.from("trial_codes").update(patch).eq("id",data.id);if(error)throw new Error("Não foi possível salvar o código.");
  }
  if(data.action==="signupTrial"){
    // Only stops new signups from starting the welcome trial; trials already running keep their time.
    const {error}=await supabaseAdmin.from("app_settings").update({signup_trial_enabled:data.enabled}).eq("id",true);if(error)throw new Error("Não foi possível salvar o teste grátis do cadastro.");
  }
  const now=Date.now();
  const [notices,receipts,profiles,installs,codes,trialLicenses,signup]=await Promise.all([
    context.supabase.from("desktop_notices").select("*").order("created_at",{ascending:false}).limit(30),
    context.supabase.from("desktop_notice_receipts").select("*").order("delivered_at",{ascending:false}).limit(5000),
    context.supabase.from("profiles").select("id,name,email").order("created_at",{ascending:false}).limit(1000),
    context.supabase.from("desktop_installations").select("user_id,last_seen,last_login_at,machine_name,os_name,last_ip,version,revoked_at").order("last_seen",{ascending:false}).limit(1000),
    context.supabase.from("trial_codes").select("id,code,enabled,trial_days,blocked_message,created_at,trial_claims(id)").order("created_at",{ascending:false}).limit(100),
    context.supabase.from("desktop_licenses").select("user_id,trial_code_id,expires_at").not("trial_code_id","is",null).limit(5000),
    context.supabase.from("app_settings").select("signup_trial_enabled,signup_trial_code").eq("id",true).maybeSingle(),
  ]);
  if(notices.error||receipts.error||profiles.error||installs.error||codes.error||trialLicenses.error)throw new Error("Não foi possível carregar avisos e códigos.");
  const lastSeen=new Map<string,{lastSeen:string;lastLogin:string|null;machine:string;os:string;ip:string|null;version:string}>();
  for(const i of installs.data){if(i.revoked_at||lastSeen.has(i.user_id))continue;lastSeen.set(i.user_id,{lastSeen:i.last_seen,lastLogin:i.last_login_at,machine:i.machine_name,os:i.os_name,ip:i.last_ip,version:i.version});}
  const people:Omit<NoticeRowOut,'deliveredAt'|'deliveredOnline'|'shownAt'|'closedAt'|'clickedAt'>[]=profiles.data.map((p:{id:string;name:string;email:string})=>{const s=lastSeen.get(p.id);return {id:p.id,name:p.name,email:p.email,lastSeen:s?.lastSeen??null,lastLogin:s?.lastLogin??null,machine:s?.machine??"",os:s?.os??"",ip:s?.ip??null,version:s?.version??"",online:!!s&&now-Date.parse(s.lastSeen)<NOTICE_ONLINE_MS};});
  const installed=people.filter((p:{lastSeen:string|null})=>p.lastSeen);
  const list=notices.data.map((n:any)=>{
    const rs=receipts.data.filter((r:any)=>r.notice_id===n.id);
    const targets=n.audience==="all"?installed:people.filter((p:{id:string})=>noticeTargets(n,p.id));
    const rows:NoticeRowOut[]=targets.map((p:any)=>{const r=rs.find((x:any)=>x.user_id===p.id);return {...p,deliveredAt:r?.delivered_at??null,deliveredOnline:r?.delivered_online??null,shownAt:r?.shown_at??null,closedAt:r?.closed_at??null,clickedAt:r?.clicked_at??null};});
    return {...(n as NoticeRow),rows,stats:{targets:rows.length,received:rows.filter((r:any)=>r.deliveredAt).length,seen:rows.filter((r:any)=>r.shownAt).length,clicked:rows.filter((r:any)=>r.clickedAt).length}};
  });
  const codeList:{id:string;code:string;enabled:boolean;days:number;message:string;createdAt:string;claims:number;activeUsers:number}[]=codes.data.map((c:any)=>{const users=trialLicenses.data.filter((l:any)=>l.trial_code_id===c.id);return {id:c.id,code:c.code,enabled:c.enabled,days:c.trial_days,message:c.blocked_message,createdAt:c.created_at,claims:c.trial_claims?.length||0,activeUsers:users.filter((l:any)=>l.expires_at&&Date.parse(l.expires_at)>now).length};});
  return {notices:list,people,codes:codeList,signupTrial:{enabled:signup.data?.signup_trial_enabled===true,code:String(signup.data?.signup_trial_code??"")}};
});

/** Customer: start the localhost free trial with a promotional code (one per account and per IP). */
export const redeemDesktopTrial=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(z.object({code:z.string().trim().min(4).max(40)})).handler(async({data,context})=>{
  const ip=getRequestHeader("cf-connecting-ip")||(process.env['MRO_DEPLOYMENT_MODE']==="vps"?getRequestHeader("x-motionmro-client-ip"):undefined)||(getRequestUrl().hostname==="localhost"&&process.env['NODE_ENV']!=="production"?"127.0.0.1":undefined);
  if(!ip)throw new Error("Não foi possível confirmar seu acesso para ativar o teste. Tente novamente em instantes.");
  const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(`motionmro-trial:${ip}`));
  const ipHash=Array.from(new Uint8Array(bytes)).map(b=>b.toString(16).padStart(2,"0")).join("");
  const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
  const {data:until,error}=await supabaseAdmin.rpc("claim_desktop_trial",{p_user:context.userId,p_code:data.code,p_ip:ipHash});
  if(error)throw new Error(error.message);
  return {expiresAt:until as string};
});
