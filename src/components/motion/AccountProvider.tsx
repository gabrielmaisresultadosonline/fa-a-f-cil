import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { useRouter } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { accountInfo } from "@/lib/saas.functions";
import { loadPublicSettings } from '@/lib/publicSettings';
import { setPublicSettings, type Precos } from "@/lib/settings";
import { REPOSITORY_CHANGED } from '@/lib/cloudRepository';
import { clearOverlayProductions } from '@/lib/overlayProduction';
import { clearMotionProductions } from '@/lib/motionProduction';
import { toast } from 'sonner';
import { redeemDesktopTrial } from '@/lib/desktopNotices.functions';
import { takePendingTrial, welcomeTrialToTry } from '@/lib/pendingTrial';

type Info = Awaited<ReturnType<typeof accountInfo>>;
type AccountState = { info:Info|null; loading:boolean; sales:boolean; refresh:()=>Promise<void>; signOut:()=>Promise<void> };
const AccountContext = createContext<AccountState>({info:null,loading:true,sales:false,refresh:async()=>{},signOut:async()=>{}});
export const useAccount = () => useContext(AccountContext);
export function AccountProvider({ children }: { children:ReactNode }) {
  const router=useRouter(); const [info,setInfo]=useState<Info|null>(null); const [loading,setLoading]=useState(true); const [sales,setSales]=useState(false); const [welcomeCode,setWelcomeCode]=useState<string|null>(null);
  const refresh=useCallback(async()=>{
    try {
      const { data:user }=await supabase.auth.getUser();
      const settings=await loadPublicSettings();
      setWelcomeCode(settings?.signup_trial_code ?? "");
      if (settings) { setSales(settings.sales_enabled); setPublicSettings({ servidor:settings.render_url || "http://localhost:4400",modelo:settings.model,precos:settings.prices as unknown as Precos,motor:"hyperframes" }); }
      setInfo(user.user ? await accountInfo() : null);
    } catch { setInfo(null); } finally { setLoading(false); }
  },[]);
  useEffect(()=>{ void refresh(); },[refresh]);
  // A promotional code typed at signup is redeemed on the first signed-in load (also after e-mail confirmation).
  const uid=info?.profile.id, localInstall=info?.localInstallation;
  useEffect(()=>{
    if (!uid || localInstall) return;
    if (welcomeCode === null) return;
    const typed=takePendingTrial(); const code=typed ?? welcomeTrialToTry(welcomeCode,uid); if (!code) return;
    redeemDesktopTrial({data:{code}}).then((r)=>{
      toast.success(`Teste grátis liberado até ${new Date(r.expiresAt).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"})}.`);
      void router.options.context.queryClient.invalidateQueries();
    }).catch((e:unknown)=>{ if (!typed) return; toast.error(`Código promocional não aplicado: ${e instanceof Error ? e.message : "tente novamente na sua área."}`,{duration:12000}); });
  },[uid,localInstall,router,welcomeCode]);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const changed = () => { clearTimeout(timer); timer=setTimeout(()=>{void router.options.context.queryClient.invalidateQueries({queryKey:['project-history']});},200); };
    window.addEventListener(REPOSITORY_CHANGED,changed);
    return () => {clearTimeout(timer);window.removeEventListener(REPOSITORY_CHANGED,changed);};
  }, [router]);
  // One identity subscriber for the whole app; never refetch protected state on sign-out.
  useEffect(()=>{
    const { data:{subscription} }=supabase.auth.onAuthStateChange((event)=>{
      if (!["SIGNED_IN","SIGNED_OUT","USER_UPDATED"].includes(event)) return;
      if (event === "SIGNED_OUT") { clearOverlayProductions();clearMotionProductions();router.options.context.queryClient.clear();setInfo(null); setLoading(false); void router.invalidate(); return; }
      // Supabase callback must not await additional auth calls inside its lock.
      setTimeout(()=>{ void refresh(); void router.invalidate(); void router.options.context.queryClient.invalidateQueries(); },0);
    });
    return ()=>subscription.unsubscribe();
  },[refresh,router]);
  const signOut=async()=>{
    await router.options.context.queryClient.cancelQueries(); router.options.context.queryClient.clear();
    await supabase.auth.signOut(); setInfo(null); await router.navigate({to:"/auth",replace:true});
  };
  return <AccountContext.Provider value={{info,loading,sales,refresh,signOut}}>{children}</AccountContext.Provider>;
}