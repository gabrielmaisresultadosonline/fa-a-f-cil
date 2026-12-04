import { supabase } from "@/integrations/supabase/client";
import { repositoryOwner } from "./repositoryOwner";
import { faceImage } from "./faceImage.functions";
import type { MotionImage } from "./imageSearch";
export { FACE_PLAN_RULE } from "./faceRule";

/** One private reference face per account, owner-prefixed like every other customer asset. */
export const FACE_FILE = "rosto/referencia";
const bucket = () => supabase.storage.from("customer-assets");
export const FACE_CHANGED = "motionmro:face-changed";

export async function hasFaceReference() {
  const uid = await repositoryOwner();
  // Download instead of list: the Windows local storage service has no list endpoint.
  const { data, error } = await bucket().download(`${uid}/${FACE_FILE}`);
  return !error && !!data && data.size > 0;
}
export async function faceReferenceUrl() {
  const uid = await repositoryOwner();
  const { data, error } = await bucket().download(`${uid}/${FACE_FILE}`);
  return error || !data ? null : URL.createObjectURL(data);
}
export async function saveFaceReference(file: File) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error("Envie uma foto JPG, PNG ou WEBP.");
  if (file.size > 10 * 1024 * 1024) throw new Error("A foto precisa ter até 10 MB.");
  const uid = await repositoryOwner();
  await bucket().remove([`${uid}/${FACE_FILE}`]).catch(() => {});
  const { error } = await bucket().upload(`${uid}/${FACE_FILE}`, file, { contentType: file.type, upsert: true });
  if (error) throw new Error("Não foi possível salvar a foto do rosto.");
  window.dispatchEvent(new Event(FACE_CHANGED));
}
export async function removeFaceReference() {
  const uid = await repositoryOwner();
  const { error } = await bucket().remove([`${uid}/${FACE_FILE}`]);
  if (error) throw new Error("Não foi possível remover a foto.");
  window.dispatchEvent(new Event(FACE_CHANGED));
}

/** Generates the scene image with the saved face; failures fall back to no image so production continues. */
export async function faceSceneImage(projectId: string, prompt: string, largura: number, altura: number): Promise<MotionImage | null> {
  try {
    const r = await faceImage({ data: { projectId, prompt: prompt.slice(0, 600), largura, altura } });
    return { src: r.src, width: r.width, height: r.height, titulo: "Imagem gerada com o seu rosto", credito: "Gerada por IA a partir da sua foto", licenca: "Uso próprio", pagina: "" };
  } catch (e) {
    console.warn("Imagem com rosto indisponível", e);
    return null;
  }
}
