import { useState } from "react";
import { Loader2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { desktopOffers, type DesktopPlan } from "@/lib/desktopPolicy";
import { desktopAdmin } from "@/lib/desktopAdmin.functions";

export function GrantDesktopPlan({ userId, hasPlan, onDone }: { userId: string; hasPlan: boolean; onDone: () => Promise<void> }) {
  const [plan, setPlan] = useState<DesktopPlan>("mensal");
  const [busy, setBusy] = useState(false);
  async function grant() {
    setBusy(true);
    try {
      await desktopAdmin({ data: { action: "plan", userId, plan } });
      await onDone();
      toast.success("Plano ativado. O cliente entra no localhost com o mesmo e-mail e senha.");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível liberar o plano."); }
    finally { setBusy(false); }
  }
  return <div className="flex flex-wrap items-center gap-2">
    <select aria-label="Plano a liberar" disabled={busy} value={plan} onChange={event => { const selected = desktopOffers.find(offer => offer.id === event.target.value); if (selected) setPlan(selected.id); }} className="h-9 rounded-md border border-input bg-background px-2 text-sm">
      {desktopOffers.map(offer => <option key={offer.id} value={offer.id}>{offer.name} · R$ {offer.price} · {offer.days} dias</option>)}
    </select>
    <Button size="sm" variant="outline" disabled={busy} onClick={() => void grant()}>{busy ? <Loader2 className="animate-spin" /> : <ShieldCheck />}{hasPlan ? "Renovar / trocar" : "Liberar plano"}</Button>
  </div>;
}