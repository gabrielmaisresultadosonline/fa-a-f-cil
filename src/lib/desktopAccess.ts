import { createServerOnlyFn } from "@tanstack/react-start";
/** Local copies verify the central license before every paid operation. Cloud/VPS paths are unchanged. */
export const assertDesktopAccess=createServerOnlyFn(async(userId:string)=>{
  if(process.env['MRO_DEPLOYMENT_MODE']!=="desktop")return;
  const secret=process.env['MRO_DESKTOP_BRIDGE_KEY'];
  if(!secret)throw new Error("Instalação local incompleta. Execute INSTALAR novamente.");
  const r=await fetch("http://127.0.0.1:4410/license",{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${secret}`},body:JSON.stringify({userId}),signal:AbortSignal.timeout(45000)});
  if(!r.ok)throw new Error("Acesso local não confirmado. Verifique sua conexão e o plano no MotionMRO.");
});