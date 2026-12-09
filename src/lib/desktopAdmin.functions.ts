import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { canPublishDesktop, canRemoveCustomer, desktopExpiry, desktopPlans, desktopCustomerLicense } from "./desktopPolicy";
import { desktopStorageUrl } from "./desktopStorage";

type AdminClient=(typeof import("@/integrations/supabase/client.server"))["supabaseAdmin"];
async function saveLicense(admin:AdminClient,userId:string,plan:(typeof desktopPlans)[number]){
  const base={user_id:userId,enabled:true,plan_type:plan,expires_at:desktopExpiry(plan)};
  const full=await admin.from("desktop_licenses").upsert({...base,access_status:"active",block_reason:"",trial_code_id:null});
  if(!full.error)return full;
  console.error("desktop license save",full.error.message);
  return admin.from("desktop_licenses").upsert(base);
}
export const desktopAdmin=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(z.object({
  action:z.enum(["read","license","publish","detail","plan","create","control","forceUpdate","clearUpdate","machineLimit","resetMachine","removeUser"]),page:z.number().int().min(0).max(100000).default(0),
  maxInstallations:z.number().int().min(1).max(10).optional(),
  userId:z.uuid().optional(),id:z.uuid().optional(),enabled:z.boolean().optional(),
  status:z.enum(["active","paused","cancelled"]).optional(),reason:z.string().trim().max(2000).optional(),message:z.string().trim().max(2000).optional(),
  plan:z.enum(desktopPlans).optional(),name:z.string().trim().min(2).max(120).optional(),email:z.email().max(254).optional(),password:z.string().min(8).max(200).optional(),
})).handler(async({data,context})=>{
  const {data:admin,error:roleError}=await context.supabase.rpc("has_role",{_user_id:context.userId,_role:"admin"});
  if(roleError||!admin)throw new Error("Acesso exclusivo da administração.");
  if(process.env['MRO_DEPLOYMENT_MODE']==="desktop")throw new Error("Gerencie os clientes no domínio principal.");
  const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
  if(data.action==="machineLimit"){
    if(!data.userId||!data.maxInstallations)throw new Error("Escolha de 1 a 10 máquinas.");
    const {error}=await supabaseAdmin.from("desktop_licenses").upsert({user_id:data.userId,max_installations:data.maxInstallations});
    if(error)throw new Error("Não foi possível salvar o limite de máquinas.");
  }
  if(data.action==="resetMachine"){
    if(!data.id)throw new Error("Instalação inválida.");
    const {error}=await supabaseAdmin.from("desktop_installations").update({revoked_at:new Date().toISOString(),secret_hash:null,machine_fingerprint:null,bound_at:null}).eq("id",data.id);
    if(error)throw new Error("Não foi possível resetar esta máquina.");
  }
  if(data.action==="removeUser"){
    if(!data.userId)throw new Error("Cliente inválido.");
    const role=await supabaseAdmin.from("user_roles").select("id").eq("user_id",data.userId).eq("role","admin").limit(1);
    if(role.error)throw new Error("Não foi possível conferir este cadastro.");
    if(!canRemoveCustomer(data.userId,context.userId,role.data.length>0))throw new Error("Contas da administração não podem ser removidas por aqui.");
    const files=await supabaseAdmin.from("desktop_generations").select("video_path,upload_path").eq("user_id",data.userId).limit(1000);
    const paths=(files.data??[]).flatMap(f=>[f.video_path,f.upload_path]).filter((v):v is string=>!!v);
    // O resgate de teste não tem vínculo com o perfil: apagar aqui libera o IP para um novo teste.
    const claims=await supabaseAdmin.from("trial_claims").delete().eq("user_id",data.userId);
    if(claims.error)throw new Error("Não foi possível liberar o IP deste cadastro.");
    const gone=await supabaseAdmin.auth.admin.deleteUser(data.userId);
    if(gone.error){console.error("remove user",gone.error.message);throw new Error("Não foi possível remover o cadastro.");}
    if(paths.length){const r=await supabaseAdmin.storage.from("customer-assets").remove(paths);if(r.error)console.error("remove user files",r.error.message);}
  }
  if(data.action==="control"){
    if(!data.userId)throw new Error("Cliente inválido.");
    const {error}=await supabaseAdmin.from("desktop_licenses").upsert({user_id:data.userId,...(data.status?{access_status:data.status,enabled:data.status==="active",block_reason:data.reason||""}:{}),...(data.message!==undefined?{message:data.message,message_id:crypto.randomUUID(),message_at:new Date().toISOString()}: {})});
    if(error)throw new Error("Não foi possível enviar o controle.");
  }
  if(data.action==="forceUpdate"||data.action==="clearUpdate"){
    const {serverVersion}=await import("./appVersion.server");
    const version=data.action==="forceUpdate"?await serverVersion():"";
    if(data.action==="forceUpdate"&&!version)throw new Error("Versão do servidor desconhecida. Rode o update-vps.sh na VPS e tente novamente.");
    const {error}=await supabaseAdmin.from("desktop_update_policy").upsert({id:true,required_version:version||"",message:data.message||"",forced_at:new Date().toISOString()});
    if(error)throw new Error("Não foi possível salvar a atualização obrigatória.");
  }
  if(data.action==="license"){
    if(!data.userId||typeof data.enabled!=="boolean")throw new Error("Cliente inválido.");
    const {error}=await supabaseAdmin.from("desktop_licenses").upsert({user_id:data.userId,enabled:data.enabled,access_status:data.enabled?"active":"paused"});
    if(error)throw new Error("Não foi possível alterar o acesso.");
  }
  if(data.action==="plan"){
    if(!data.userId||!data.plan)throw new Error("Plano inválido.");
    const {error}=await saveLicense(supabaseAdmin,data.userId,data.plan);
    if(error)throw new Error("Não foi possível salvar o plano.");
  }
  if(data.action==="create"){
    if(!data.email||!data.password||!data.name||!data.plan)throw new Error("Preencha nome, e-mail, senha e plano.");
    const {data:created,error}=await supabaseAdmin.auth.admin.createUser({email:data.email,password:data.password,email_confirm:true,user_metadata:{name:data.name}});
    if(error||!created.user)throw new Error(error?.message?.includes("already")?"Este e-mail já tem cadastro. Use o plano na lista abaixo.":"Não foi possível criar o usuário.");
    let profile=false;for(let i=0;i<10&&!profile;i++){const r=await supabaseAdmin.from("profiles").select("id").eq("id",created.user.id).maybeSingle();profile=!!r.data;if(!profile)await new Promise(r=>setTimeout(r,300));}
    if(!profile)throw new Error("Usuário criado, mas o perfil não ficou pronto. Atualize a lista.");
    const {error:lic}=await saveLicense(supabaseAdmin,created.user.id,data.plan);
    if(lic)throw new Error("Usuário criado, mas não foi possível salvar o plano.");
  }
  let detail:null|{items:{label:string;html:string;rejected:string}[];url:string|null}=null;
  if(data.action==="publish"||data.action==="detail"){
    if(!data.id)throw new Error("Geração inválida.");
    const {data:row,error}=await context.supabase.from("desktop_generations").select("items,video_path,allow_public").eq("id",data.id).single();
    if(error||!row)throw new Error("Geração não encontrada.");
    if(data.action==="publish"){
      if(typeof data.enabled!=="boolean")throw new Error("Opção inválida.");
      if(data.enabled&&!canPublishDesktop(row.allow_public,row.video_path))throw new Error("Publicação exige MP4 e autorização do cliente.");
      const {error:save}=await supabaseAdmin.from("desktop_generations").update({published:data.enabled}).eq("id",data.id);
      if(save)throw new Error("Não foi possível alterar a publicação.");
    }else{
      const url=row.video_path?(await supabaseAdmin.storage.from("customer-assets").createSignedUrl(row.video_path,300)).data?.signedUrl||null:null;
      const parsed=z.array(z.object({label:z.string(),html:z.string(),rejected:z.string().default("")})).safeParse(row.items);
      detail={items:parsed.success?parsed.data:[],url:url?desktopStorageUrl(url):null};
    }
  }
  const from=data.page*20;
  const [customers,generations]=await Promise.all([
    context.supabase.from("profiles").select("id,name,email,created_at,desktop_licenses(*)",{count:"exact"}).order("created_at",{ascending:false}).range(from,from+19),
    context.supabase.from("desktop_generations").select("id,name,kind,width,height,duration,allow_public,published,video_path,updated_at,profiles(name,email)",{count:"exact"}).order("updated_at",{ascending:false}).range(from,from+19),
  ]);
  if(customers.error||generations.error)throw new Error("Não foi possível carregar os clientes.");
  const ids=customers.data.map(p=>p.id);
  const installations=ids.length?await context.supabase.from("desktop_installations").select("id,user_id,version,last_seen,created_at,studio_seen_at,machine_name,os_name,os_version,first_ip,last_ip,bound_at,last_login_at,revoked_at").in("user_id",ids).order("last_seen",{ascending:false}).limit(200):{data:[],error:null};
  if(installations.error)throw new Error("Não foi possível carregar as instalações.");
  const licenses=customers.data.map(p=>desktopCustomerLicense(p,p.desktop_licenses));
  const {serverVersion}=await import("./appVersion.server");
  const policy=await supabaseAdmin.from("desktop_update_policy").select("required_version,message,forced_at").maybeSingle();
  return {serverVersion:await serverVersion(),update:policy.data||null,licenses,installations:installations.data??[],generations:generations.data,count:Math.max(customers.count||0,generations.count||0),customerCount:customers.count||0,detail};
});