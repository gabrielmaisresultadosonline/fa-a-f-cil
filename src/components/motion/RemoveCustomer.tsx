import { useState } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { desktopAdmin } from "@/lib/desktopAdmin.functions";

export function RemoveCustomer({ userId, label, onDone }: { userId: string; label: string; onDone: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  async function remove() {
    if (!window.confirm(`Remover o cadastro de ${label}? Plano, teste, máquinas, projetos e vídeos enviados serão apagados e não voltam. O e-mail e o IP ficam livres para um novo cadastro com teste.`)) return;
    setBusy(true);
    try {
      await desktopAdmin({ data: { action: "removeUser", userId, page: 0 } });
      toast.success("Cadastro removido. E-mail e IP liberados para cadastrar de novo.");
      await onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível remover o cadastro.");
    } finally { setBusy(false); }
  }
  return <Button type="button" variant="destructive" size="sm" disabled={busy} onClick={() => void remove()}>{busy ? <Loader2 className="animate-spin" /> : <Trash2 />}Remover usuário</Button>;
}
