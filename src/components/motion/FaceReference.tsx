import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ScanFace, Trash2, Upload, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { FACE_CHANGED, faceReferenceUrl, hasFaceReference, removeFaceReference, saveFaceReference } from "@/lib/faceReference";

/** Whether this account has a saved face; refreshes when the photo is saved or removed. */
export function useFaceReference() {
  const [has, setHas] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    const check = () => void hasFaceReference().then((v) => { if (alive) setHas(v); }).catch(() => { if (alive) setHas(false); });
    check(); window.addEventListener(FACE_CHANGED, check);
    return () => { alive = false; window.removeEventListener(FACE_CHANGED, check); };
  }, []);
  return has;
}

/** Profile setting: upload, preview and remove the reference face. */
export function FaceReferenceSettings() {
  const [url, setUrl] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  async function load() { const next = await faceReferenceUrl().catch(() => null); setUrl((old) => { if (old) URL.revokeObjectURL(old); return next; }); }
  useEffect(() => { void load(); }, []);
  async function save(file?: File) {
    if (!file) return; setBusy(true);
    try { await saveFaceReference(file); await load(); toast.success("Foto do rosto salva. Agora você pode ativar a opção ao criar."); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível salvar."); } finally { setBusy(false); }
  }
  async function remove() {
    if (!confirm("Remover a foto do seu rosto? A opção deixará de ficar disponível nas criações.")) return;
    setBusy(true); try { await removeFaceReference(); await load(); toast.success("Foto removida."); } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível remover."); } finally { setBusy(false); }
  }
  return <section className="space-y-4 border-t border-border pt-6">
    <h2 className="flex items-center gap-2 text-xl font-semibold"><ScanFace />Imagem com meu rosto</h2>
    <p className="max-w-2xl text-sm text-muted-foreground">Envie uma foto nítida do seu rosto, de frente e bem iluminada. Quando a opção estiver ativada numa criação, a IA decide em quais momentos uma pessoa deve aparecer e gera essas imagens só com o seu rosto. A foto fica privada na sua conta.</p>
    <div className="flex flex-wrap items-center gap-4">
      <div className="grid h-28 w-28 shrink-0 place-items-center overflow-hidden rounded-lg border border-border bg-muted">{url ? <img src={url} alt="Seu rosto salvo" className="h-full w-full object-cover" /> : <ScanFace className="h-8 w-8 text-muted-foreground" />}</div>
      <div className="flex flex-wrap gap-2">
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" aria-label="Foto do rosto" className="hidden" onChange={(e) => { void save(e.target.files?.[0]); e.target.value = ""; }} />
        <Button disabled={busy} onClick={() => input.current?.click()}>{busy ? <Loader2 className="animate-spin" /> : <Upload />}{url ? "Trocar foto" : "Enviar foto"}</Button>
        {url && <Button variant="outline" disabled={busy} onClick={() => void remove()} className="text-destructive"><Trash2 />Remover</Button>}
      </div>
    </div>
  </section>;
}

/** Creation toggle: can only be switched on after a face is saved. */
export function FaceToggle({ checked, onChange, disabled }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  const has = useFaceReference();
  useEffect(() => { if (has === false && checked) onChange(false); }, [has, checked, onChange]);
  return <div className="mt-3">
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={disabled || !has} checked={checked && !!has} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 accent-primary" />Usar imagens com meu rosto (a IA decide quando aparecem)</label>
    {has === false && <p className="ml-6 mt-1 text-xs text-muted-foreground">Salve primeiro a foto do seu rosto em <Link to="/perfil" className="text-primary underline">Perfil</Link> para ativar.</p>}
  </div>;
}
