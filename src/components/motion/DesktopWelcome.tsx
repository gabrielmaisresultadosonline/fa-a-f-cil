import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { CircleHelp, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { desktopRequest } from "@/lib/desktopClient";
import { remainingDays, DESKTOP_SUPPORT_URL } from "@/lib/desktopExperience";
export function DesktopWelcome({name}:{name:string}) {
  const [license,setLicense]=useState<{licenseExpiresAt:string|null;name:string}|null>(null);
  const [error,setError]=useState(false);
  useEffect(()=>{let active=true;const load=()=>desktopRequest<{licenseExpiresAt:string|null;name:string}>("/desktop/license").then(r=>{if(active){setLicense(r);setError(false);}}).catch(()=>{if(active)setError(true);});void load();const timer=setInterval(()=>void load(),60000);return()=>{active=false;clearInterval(timer);};},[]);
  const days=license?remainingDays(license.licenseExpiresAt):null;
  return <div className="flex w-full flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
    <div className="min-w-0"><p className="break-words text-sm font-medium text-primary">Seja bem-vindo, {license?.name||name}</p><p className="mt-1 text-xs text-accent">{error?"Validade indisponível — confira a conexão com motionmro.com.br":!license?"Consultando validade…":days===null?"Acesso sem vencimento":`Você tem ${days} ${days===1?"dia":"dias"} para utilizar.`}</p></div>
    <div className="flex flex-wrap gap-2"><Button asChild size="sm" variant="outline"><Link to="/perfil"><UserRound/>PERFIL</Link></Button><Button asChild size="sm"><a href={DESKTOP_SUPPORT_URL} target="_blank" rel="noopener noreferrer"><CircleHelp/>Suporte</a></Button></div>
  </div>;
}