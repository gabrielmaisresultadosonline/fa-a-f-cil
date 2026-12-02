import { useAccount } from "./AccountProvider";
export function StudioBalance() {
  const { info } = useAccount();
  if (!info || info.localInstallation) return null;
  return <section className="mb-6 border-b border-border pb-5"><p className="text-sm text-muted-foreground">{info.profile.name || "Seu estúdio"}</p><p className="text-lg font-semibold">{info.admin ? "Conta administrativa" : "Acesso por plano"}</p></section>;
}
