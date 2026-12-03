import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { speechSegments } from './speechSegments';
export const transcribeAudio=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator((input:FormData)=>{
  if(!(input instanceof FormData))throw new Error("Áudio inválido.");
  const file=input.get("file"),id=input.get("projectId");
  if(!(file instanceof Blob)||file.size>25*1024*1024||file.size<44||typeof id!=="string"||!/^[0-9a-f-]{36}$/i.test(id))throw new Error("Áudio ou projeto inválido.");
  return input;
}).handler(async({data,context})=>{
  const {assertDesktopAccess}=await import("./desktopAccess");await assertDesktopAccess(context.userId);
  const projectId=String(data.get("projectId"));const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
  const {data:generationId,error:denied}=await supabaseAdmin.rpc("generation_call",{p_user:context.userId,p_project:projectId});if(denied)throw new Error(denied.message);
  const {openaiToken}=await import("./saas.server");const token=await openaiToken();const file=data.get("file");if(!(file instanceof Blob))throw new Error("Áudio inválido.");
  const form=new FormData();form.append("file",file,"audio.wav");form.append("model","whisper-1");form.append("response_format","verbose_json");form.append("timestamp_granularities[]","segment");
  if (data.get('words') === 'true') form.append('timestamp_granularities[]', 'word');
  const {fetchWithRetry}=await import("./netRetry.server");
  const response=await fetchWithRetry("a OpenAI (transcrição)","https://api.openai.com/v1/audio/transcriptions",()=>({method:"POST",headers:{Authorization:`Bearer ${token}`},body:form})).catch(async(e:unknown)=>{await supabaseAdmin.rpc("finish_generation",{p_user:context.userId,p_project:projectId,p_failed:true});throw e;});
  if(!response.ok){
    const detail=await response.json().then((d:{error?:{message?:string}})=>String(d.error?.message??"")).catch(()=>"");
    console.error(`[transcrição] OpenAI ${response.status}: ${detail.slice(0,300)}`);
    await supabaseAdmin.rpc("finish_generation",{p_user:context.userId,p_project:projectId,p_failed:true});
    const why=response.status===401?"o token da OpenAI em Administração é inválido":response.status===429?"a conta OpenAI está sem saldo ou no limite":/too short/i.test(detail)?"o trecho de áudio é curto demais":/format|decode|corrupt|invalid file/i.test(detail)?"o áudio extraído do vídeo veio em formato inválido":detail?detail.replace(/sk-[\w-]+/g,"").slice(0,160):"";
    throw new Error(`Transcrição indisponível (${response.status}${why?`: ${why}`:""}). A reserva foi devolvida.`);
  }
  const result=await response.json() as {duration?:number;segments?:{start:number;end:number;text:string}[];words?:{start:number;end:number;word:string}[]};
  const duration=result.duration??Math.max(0,(file.size-44)/32000);
  const {error}=await supabaseAdmin.from("usage_costs").insert({user_id:context.userId,project_id:projectId,generation_id:generationId,kind:"transcricao",stage:"Transcrição",model:"whisper-1",units:duration/60});if(error)throw new Error("Não foi possível registrar o custo da transcrição.");
  return data.get('words') === 'true' && result.words?.length ? speechSegments(result.words) : (result.segments??[]).map((s)=>({inicio:s.start,fim:s.end,texto:s.text}));
});