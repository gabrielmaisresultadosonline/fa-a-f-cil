import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { canPublishDesktop } from "./desktopPolicy";
import { desktopStorageUrl } from "./desktopStorage";

export const desktopAdmin=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(z.object({
  action:z.enum(["read","license","publish","detail"]),page:z.number().int().min(0).max(100000).default(0),
  userId:z.uuid().optional(),id:z.uuid().optional(),enabled:z.boolean().optional(),
})).handler(async({data,context})=>{
  const {data:admin,error:roleError}=await context.supabase.rpc("has_role",{_user_id:context.userId,_role:"admin"});
  if(roleError||!admin)throw new Error("Acesso exclusivo da administração.");
  if(process.env['MRO_DEPLOYMENT_MODE']==="desktop")throw new Error("Gerencie os clientes no domínio principal.");
  const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
  if(data.action==="license"){
    if(!data.userId||typeof data.enabled!=="boolean")throw new Error("Cliente inválido.");
    const {error}=await supabaseAdmin.from("desktop_licenses").upsert({user_id:data.userId,enabled:data.enabled});
    if(error)throw new Error("Não foi possível alterar o acesso.");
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
  const [licenses,installations,generations]=await Promise.all([
    context.supabase.from("desktop_licenses").select("*,profiles(name,email)",{count:"exact"}).order("created_at",{ascending:false}).range(from,from+19),
    context.supabase.from("desktop_installations").select("*").order("last_seen",{ascending:false}).range(from,from+19),
    context.supabase.from("desktop_generations").select("id,name,kind,width,height,duration,allow_public,published,video_path,updated_at,profiles(name,email)",{count:"exact"}).order("updated_at",{ascending:false}).range(from,from+19),
  ]);
  if(licenses.error||installations.error||generations.error)throw new Error("Não foi possível carregar as instalações.");
  return {licenses:licenses.data,installations:installations.data,generations:generations.data,count:Math.max(licenses.count||0,generations.count||0),detail};
});