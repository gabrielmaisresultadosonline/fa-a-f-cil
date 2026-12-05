import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { desktopInstallationError, desktopRequestInput } from "./desktopPolicy";
import { desktopControl } from "./desktopControl";
import { desktopStorageUrl } from "./desktopStorage";
import { updateRequired } from "./appVersion";
import { pendingNotices, recordNoticeEvent } from "./desktopNotices.server";

export function publicClient() {
  const url = process.env['SUPABASE_URL'], key = process.env['SUPABASE_PUBLISHABLE_KEY'];
  if (!url || !key) throw new Error("Serviço de acesso indisponível.");
  return createClient<Database>(url, key, { auth:{persistSession:false,autoRefreshToken:false}, global:{fetch:(input,init)=>{
    const h=new Headers(init?.headers); if(key.startsWith("sb_")&&h.get("Authorization")===`Bearer ${key}`)h.delete("Authorization");h.set("apikey",key);return fetch(input,{...init,headers:h});
  }} });
}
export async function publicDesktopShowcase() {
  const {data,error}=await publicClient().from("desktop_generations").select("id,kind,width,height,duration,video_path").eq("published",true).eq("allow_public",true).order("updated_at",{ascending:false}).limit(24);
  if(error||!data?.length)return [];
  // The public projection above authorizes only approved rows; privileged work is limited to signing their private media.
  const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
  return (await Promise.all(data.map(async row=>{
    if(!row.video_path)return null;
    const {data:signed}=await supabaseAdmin.storage.from("customer-assets").createSignedUrl(row.video_path,60);
    return signed?{id:row.id,kind:row.kind,width:row.width,height:row.height,duration:row.duration,url:desktopStorageUrl(signed.signedUrl)}:null;
  }))).filter(row=>row!==null);
}
// Servers updated before their database migration keep validating with the legacy license columns.
async function licenseRow(scoped:ReturnType<typeof createClient<Database>>,userId:string){
  const full=await scoped.from("desktop_licenses").select("enabled,plan_type,expires_at,access_status,block_reason,message,message_id,trial_code_id").eq("user_id",userId).maybeSingle();
  if(!full.error)return full;
  const legacy=await scoped.from("desktop_licenses").select("enabled,plan_type,expires_at").eq("user_id",userId).maybeSingle();
  if(legacy.error)return legacy;
  return {...legacy,data:legacy.data?{...legacy.data,access_status:"active",block_reason:"",message:"",message_id:null,trial_code_id:null}:null};
}
async function licensed(token: string, allowBlocked = false) {
  const client=publicClient(); const {data,error}=await client.auth.getUser(token);
  if(error||!data.user)throw new Error("Entre novamente com sua conta MotionMRO.");
  const userId=data.user.id;
  // All role/access decisions use the customer's authenticated client, not privileged reads.
  const scoped=createClient<Database>(process.env['SUPABASE_URL'] || "", process.env['SUPABASE_PUBLISHABLE_KEY'] || "", {auth:{persistSession:false}, global:{headers:{Authorization:`Bearer ${token}`}}});
  const [account,license,role]=await Promise.all([scoped.from("saas_accounts").select("plan").eq("user_id",userId).single(),licenseRow(scoped,userId),scoped.rpc("has_role",{_user_id:userId,_role:"admin"})]);
  if(account.error||license.error||role.error)throw new Error("Não foi possível verificar sua licença.");
  let trialCode:{enabled:boolean;blocked_message:string}|null=null;
  const trialId=license.data&&"trial_code_id" in license.data?license.data.trial_code_id:null;
  if(trialId){
    // trial_codes is admin-readable only; this narrow privileged read exposes just the code's state to the decision.
    const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
    const {data:code}=await supabaseAdmin.from("trial_codes").select("enabled,blocked_message").eq("id",trialId).maybeSingle();
    trialCode=code??null;
  }
  const control=desktopControl(license.data?{...license.data,trial_code:trialCode}:null,role.data===true);
  if(!control.allowed&&!allowBlocked)throw new Error(control.reason);
  const {data:profile}=await scoped.from("profiles").select("name").eq("id",userId).single();
  return {control,userId,plan:license.data?.plan_type||account.data?.plan||"none",licenseExpiresAt:license.data?.expires_at||null,name:profile?.name||data.user.email?.split("@")[0]||"",client};
}
type IdentityInput = { installationKey?:string|undefined;machineFingerprint?:string|undefined;machineName?:string|undefined;osName?:string|undefined;osVersion?:string|undefined };
type InstallationIdentity = { key:string;fingerprint:string;machineName:string;osName:string;osVersion:string };
function identity(input:IdentityInput):InstallationIdentity|null {
  if(!input.installationKey||!input.machineFingerprint||!input.machineName||!input.osName||!input.osVersion)return null;
  return {key:input.installationKey,fingerprint:input.machineFingerprint,machineName:input.machineName,osName:input.osName,osVersion:input.osVersion};
}
async function secretHash(value:string) {
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,"0")).join("");
}
function requestIp(request:Request) {
  return (request.headers.get("cf-connecting-ip")||request.headers.get("x-forwarded-for")?.split(",")[0]||"").trim().slice(0,80)||null;
}
async function installation(id:string,userId:string,device:InstallationIdentity|null) {
  const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
  const {data,error}=await supabaseAdmin.rpc("verify_desktop_installation",{p_installation_id:id,p_user_id:userId,p_secret_hash:device?await secretHash(device.key):"",p_machine_fingerprint:device?.fingerprint??""});
  if(error)throw new Error(error.message);
  if(data!==true)throw new Error("installation_unknown");
}
export async function desktopApi(request:Request) {
  try {
    if(Number(request.headers.get("content-length")||0)>8*1024*1024)return Response.json({erro:"Envio muito grande."},{status:413});
    const bodyReader=request.body?.getReader();let bytes=0,raw="";const decoder=new TextDecoder();
    if(bodyReader)for(;;){const chunk=await bodyReader.read();if(chunk.done)break;bytes+=chunk.value.byteLength;if(bytes>8*1024*1024){await bodyReader.cancel();return Response.json({erro:"Envio muito grande."},{status:413});}raw+=decoder.decode(chunk.value,{stream:true});}raw+=decoder.decode();
    const d=desktopRequestInput.parse(JSON.parse(raw));
    if(d.action==="refresh") {
      const client=publicClient();const {data,error}=await client.auth.refreshSession({refresh_token:d.refreshToken});
      if(error||!data.session)throw new Error("Entre novamente na sua conta.");
      const account=await licensed(data.session.access_token,true);
      if(d.installationId)await installation(d.installationId,account.userId,identity(d));
      return Response.json({accessToken:data.session.access_token,refreshToken:data.session.refresh_token,expiresAt:data.session.expires_at},{headers:{"Cache-Control":"no-store"}});
    }
    let token=request.headers.get("authorization")?.replace(/^Bearer /,"")||"";
    let session: {accessToken:string;refreshToken:string;expiresAt?:number}|null=null;
    if(d.action==="login") {
      const {data,error}=await publicClient().auth.signInWithPassword({email:d.email,password:d.password});
      if(error||!data.session)throw new Error("E-mail ou senha inválidos.");
      token=data.session.access_token;session={accessToken:token,refreshToken:data.session.refresh_token,...(data.session.expires_at?{expiresAt:data.session.expires_at}:{})};
    }
    const {userId,plan,licenseExpiresAt,name,control}=await licensed(token,d.action==="check"||d.action==="notice");
    const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
    if(d.action==="login") {
      const device=identity(d);
      const l=await supabaseAdmin.from("desktop_licenses").upsert({user_id:userId},{onConflict:"user_id",ignoreDuplicates:true});
      if(l.error)throw new Error("Não foi possível vincular a instalação.");
      let canonicalId=d.installationId;
      if(device){
        const bound=await supabaseAdmin.rpc("bind_desktop_installation",{
          p_installation_id:d.installationId,p_user_id:userId,p_version:d.version,
          p_secret_hash:await secretHash(device.key),p_machine_fingerprint:device.fingerprint,
          p_machine_name:device.machineName,p_os_name:device.osName,p_os_version:device.osVersion,
          p_ip:requestIp(request)??"",p_user_agent:(request.headers.get("user-agent")||"").slice(0,300),
        });
        const boundId:string|null=bound.data;
        if(bound.error||!boundId)throw new Error(bound.error?.message||"Não foi possível vincular a instalação.");
        canonicalId=boundId;
      }else{
        // Compatibility until that PC runs ATUALIZAR; its next updated login binds the existing row.
        const old=await supabaseAdmin.from("desktop_installations").select("user_id").eq("id",d.installationId).maybeSingle();
        if(old.error)throw new Error("Não foi possível consultar a instalação no servidor. Atualize a VPS e tente novamente.");
        if(old.data&&old.data.user_id!==userId)throw new Error("installation_owner");
        const i=await supabaseAdmin.from("desktop_installations").upsert({id:d.installationId,user_id:userId,version:d.version,last_seen:new Date().toISOString()},{onConflict:"id",ignoreDuplicates:true});
        if(i.error)throw new Error("Não foi possível vincular a instalação.");
      }
      await installation(canonicalId,userId,device);
      const seen=await supabaseAdmin.from("desktop_installations").update({version:d.version,last_seen:new Date().toISOString()}).eq("id",canonicalId).eq("user_id",userId);
      if(seen.error)throw new Error("Não foi possível atualizar a instalação.");
      return Response.json({...session,installationId:canonicalId,userId,plan,licenseExpiresAt,name},{headers:{"Cache-Control":"no-store"}});
    }
    await installation(d.installationId,userId,identity(d));
    if(d.action==="check") {
      const {error}=await supabaseAdmin.from("desktop_installations").update({last_seen:new Date().toISOString(),last_ip:requestIp(request),...(d.studioActive?{studio_seen_at:new Date().toISOString()}:{}),version:d.version}).eq("id",d.installationId).eq("user_id",userId);
      if(error)throw new Error("Não foi possível confirmar a instalação.");
      // Forced updates block the studio (and every bridge request) until ATUALIZAR installs the required version.
      const policy=await supabaseAdmin.from("desktop_update_policy").select("required_version,message").maybeSingle();
      const required=policy.data?.required_version||"";
      if(updateRequired(d.version,required))return Response.json({...control,allowed:false,updateRequired:true,installedVersion:d.version,requiredVersion:required,reason:"Uma nova versão do MotionMRO é obrigatória. Feche o MotionMRO e execute ATUALIZAR na pasta do programa. Depois abra novamente.",message:policy.data?.message||control.message,userId,plan,licenseExpiresAt,name},{headers:{"Cache-Control":"no-store"}});
      const notices=await pendingNotices(userId).catch(()=>[]);
      return Response.json({...control,notices,installedVersion:d.version,userId,plan,licenseExpiresAt,name},{headers:{"Cache-Control":"no-store"}});
    }
    if(d.action==="notice"){await recordNoticeEvent(d.noticeId,userId,d.event);return Response.json({ok:true});}
    if(d.action==="consent"){
      // Compatibility with older clients: their off switch cannot revoke the permanent example authorization.
      const {error}=await supabaseAdmin.from("desktop_generations").update({allow_public:true}).eq("installation_id",d.installationId).eq("user_id",userId);
      if(error)throw new Error("Não foi possível confirmar a autorização.");return Response.json({ok:true});
    }
    if(d.action==="generation") {
      const {error}=await supabaseAdmin.from("desktop_generations").upsert({user_id:userId,installation_id:d.installationId,project_id:d.projectId,name:d.name,kind:d.kind,items:d.items,width:d.width,height:d.height,duration:d.duration,allow_public:d.allowPublic,...(!d.allowPublic?{published:false}:{}),updated_at:new Date().toISOString()},{onConflict:"installation_id,project_id"});
      if(error)throw new Error("Não foi possível guardar a geração.");return Response.json({ok:true});
    }
    const {data:row,error}=await supabaseAdmin.from("desktop_generations").select("id,video_path,upload_path,upload_bytes").eq("installation_id",d.installationId).eq("project_id",d.projectId).eq("user_id",userId).single();
    if(error||!row)throw new Error("Envie primeiro o projeto gerado.");
    const path=`${userId}/desktop/${d.installationId}/${d.projectId}/${d.renderId}.mp4`;
    if(d.action==="upload") {
      if(row.video_path===path)return Response.json({complete:true});
      const {data:upload,error:failure}=await supabaseAdmin.storage.from("customer-assets").createSignedUploadUrl(path,{upsert:true});
      const saved=await supabaseAdmin.from("desktop_generations").update({upload_path:path,upload_bytes:d.bytes}).eq("id",row.id);
      if(failure||saved.error||!upload)throw new Error("Não foi possível preparar o MP4.");
      return Response.json({url:desktopStorageUrl(upload.signedUrl)},{headers:{"Cache-Control":"no-store"}});
    }
    if(row.video_path===path)return Response.json({ok:true});
    if(row.upload_path!==path)throw new Error("Envio não autorizado.");
    const {data:signed}=await supabaseAdmin.storage.from("customer-assets").createSignedUrl(path,30);
    if(!signed)throw new Error("MP4 não recebido.");
    const probe=await fetch(signed.signedUrl,{headers:{Range:"bytes=0-11"},signal:AbortSignal.timeout(15000)});
    const size=Number(probe.headers.get("content-range")?.split("/")[1]||probe.headers.get("content-length"));
    const reader=probe.body?.getReader();const first=await reader?.read();await reader?.cancel();
    if(!probe.ok||size!==row.upload_bytes||!first?.value||new TextDecoder().decode(first.value.slice(4,8))!=="ftyp")throw new Error("MP4 incompleto ou inválido.");
    const {error:save}=await supabaseAdmin.from("desktop_generations").update({video_path:path,upload_path:null,upload_bytes:null,published:false,updated_at:new Date().toISOString()}).eq("id",row.id);
    if(save)throw new Error("Não foi possível confirmar o MP4.");
    if(row.video_path&&row.video_path!==path)await supabaseAdmin.storage.from("customer-assets").remove([row.video_path]);
    return Response.json({ok:true});
  }catch(e){
    const raw=e instanceof Error&&e.name!=="ZodError"?e.message:"Pedido inválido.";
    const failure=desktopInstallationError(raw);
    return Response.json({erro:failure.message,codigo:failure.code},{status:403,headers:{"Cache-Control":"no-store"}});
  }
}