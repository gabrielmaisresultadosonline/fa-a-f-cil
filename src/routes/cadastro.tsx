import { createFileRoute, redirect } from "@tanstack/react-router";
import { AuthForm } from "@/components/motion/AuthForm";
import { pageHead } from "@/lib/head";
import { desktopEntryRedirect, isDesktopInstallation } from "@/lib/desktopEntry";
export const Route=createFileRoute("/cadastro")({beforeLoad:()=>{if(desktopEntryRedirect("/cadastro",isDesktopInstallation()))throw redirect({to:"/dashboard",replace:true});},head:()=>pageHead("Criar conta","Cadastre-se para criar vídeos com a IA MRO."),component:()=> <AuthForm mode="signup"/>});
