import { createFileRoute, redirect, Outlet } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { isDesktopInstallation } from "@/lib/desktopEntry";
import { checkAdmin } from "@/lib/saas.functions";
// On the VPS customers only see their portal (plan, download, tutorials); creation and editing happen in the localhost.
const PORTAL_PATHS=["/dashboard","/perfil","/aulas"];
export const Route=createFileRoute("/_authenticated")({ssr:false,beforeLoad:async({location})=>{const {data,error}=await supabase.auth.getUser();if(error||!data.user)throw redirect({to:"/auth"});if(!isDesktopInstallation()&&!PORTAL_PATHS.includes(location.pathname)&&!location.pathname.startsWith("/admin")&&!(await checkAdmin().catch(()=>false)))throw redirect({to:"/dashboard",replace:true});},component:()=> <Outlet/>});
