import { useEffect,useRef,useState } from 'react';
import { createPortal } from 'react-dom';
import { LockKeyhole,MessageSquare,Phone,RefreshCw,LogOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { desktopRequest } from '@/lib/desktopClient';
import { isDesktopInstallation } from '@/lib/desktopEntry';
import { DESKTOP_SUPPORT_URL } from '@/lib/desktopExperience';
type Control={allowed:boolean;reason:string;message:string;messageId:string|null};
export function DesktopControlGate(){
 const [control,setControl]=useState<Control|null>(null),[dismissed,setDismissed]=useState<string|null>(null);const panel=useRef<HTMLDivElement>(null);
 async function check(){const {data}=await supabase.auth.getSession();if(!data.session){setControl(null);return;}try{setControl(await desktopRequest<Control>('/desktop/control'));}catch{setControl({allowed:false,reason:'Não foi possível confirmar seu acesso. Verifique sua conexão com a internet.',message:'',messageId:null});}}
 useEffect(()=>{if(!isDesktopInstallation())return;void check();const timer=setInterval(()=>void check(),5000);const off=supabase.auth.onAuthStateChange((event)=>{if(event==='SIGNED_OUT')setControl(null);});return()=>{clearInterval(timer);off.data.subscription.unsubscribe();};},[]);
 const blocked=control?.allowed===false,show=blocked||!!(control?.message&&control.messageId!==dismissed);
 useEffect(()=>{const content=document.getElementById('studio-content');if(content)content.inert=show; if(show)panel.current?.focus();return()=>{if(content)content.inert=false;};},[show,blocked]);
 if(!show||!control)return null;
 return createPortal(<div className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-background/90 p-4 backdrop-blur-3xl" onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();}if(e.key==='Tab'){const buttons=panel.current?.querySelectorAll<HTMLElement>('a,button');const first=buttons?.[0],last=buttons?.[buttons.length-1];if(e.shiftKey&&(document.activeElement===first||document.activeElement===panel.current)){e.preventDefault();last?.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}}}}><div ref={panel} tabIndex={-1} role={blocked?'alertdialog':'dialog'} aria-modal="true" aria-labelledby="central-notice-title" aria-describedby="central-notice-reason" className={`w-full max-w-lg rounded-lg border-2 bg-card p-6 outline-none sm:p-8 ${blocked?'border-destructive':'border-accent'}`}>
 {blocked?<LockKeyhole className="mb-5 size-10 text-destructive"/>:<MessageSquare className="mb-5 size-10 text-accent"/>}<p className="text-xs text-muted-foreground">MotionMRO · Atendimento</p><h2 id="central-notice-title" className={`mt-2 text-2xl font-semibold ${blocked?'text-destructive':'text-accent'}`}>{blocked?'Acesso interrompido':'Mensagem da administração'}</h2><p id="central-notice-reason" className="mt-5 whitespace-pre-wrap break-words leading-7">{blocked?control.reason:control.message}</p>{blocked&&control.message&&<p className="mt-4 whitespace-pre-wrap break-words text-muted-foreground">{control.message}</p>}<p className="mt-6 text-sm text-muted-foreground">Para resolver, fale com nosso suporte: +55 51 9283-5863.</p><div className="mt-6 flex flex-wrap gap-3"><Button asChild><a href={DESKTOP_SUPPORT_URL} target="_blank" rel="noreferrer"><Phone/>Falar com o suporte</a></Button>{blocked?<><Button variant="outline" onClick={()=>void check()}><RefreshCw/>Verificar acesso</Button><Button variant="ghost" onClick={()=>void supabase.auth.signOut()}><LogOut/>Sair</Button></>:<Button variant="outline" onClick={()=>setDismissed(control.messageId)}>Entendido</Button>}</div></div></div>,document.body);
}
