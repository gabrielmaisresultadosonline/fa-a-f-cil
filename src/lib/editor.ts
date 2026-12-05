import { createId } from "./uuid";
import { saveCloud, getCloud, listCloudMetadata, type LoadProgress } from "./cloudRepository";
import { getOverlay, type OverlayProject } from "./overlays";
import { getProject } from "./projects";
import { renderSfxWav } from "./sfx";
import { getStudioSettings, resolveRenderBase } from "./settings";

export type EditorModule = "motion" | "overlay";
export type TrackKind = "video" | "efeitos" | "musica" | "gravacao" | "audio";
export type AudioStem = "original" | "instrumental";

export interface EditorClip {
  id: string;
  assetId: string;
  nome: string;
  inicio: number;
  offset: number;
  duracao: number;
  sourceDuration: number;
  videoParts?: import('./videoEdits').VideoPart[];
  /** Entry/exit animation of a video piece; baked into the MP4 on the next assembly. */
  transicaoEntrada?: import('./videoTransitions').TransitionId;
  transicaoSaida?: import('./videoTransitions').TransitionId;
  volume: number;
  grave: number;
  agudo: number;
  blob?: Blob;
  mediaId?: string;
  servidor?: string;
  stem?: AudioStem;
  /** Source range (seconds) that has vocals removed in the instrumental stem. */
  faixaSemVoz?: { inicio: number; fim: number };
  /** Background noise already removed with DeepFilterNet. */
  ruidoRemovido?: boolean;
  /** Untouched source kept so treatment always restarts from it (never chains two reducers) and can be restored. */
  original?: ClipSource;
  /** Settings of the MRO Audio Studio treatment currently applied. */
  tratamento?: AudioTreatment;
  /** Last treated audio kept while the original is active, so A/B switching is instant. */
  tratadoGuardado?: { blob: Blob; assetId: string; tratamento: AudioTreatment };
}

export type ClipSource = Pick<EditorClip, "assetId" | "blob" | "mediaId" | "servidor" | "stem" | "faixaSemVoz">;
export interface AudioTreatment { motor: "economico" | "qualidade"; intensidade: number; modelo: string; ganho?: number }

function sourceOf(c: EditorClip): ClipSource {
  const src: ClipSource = { assetId: c.assetId };
  if (c.blob) src.blob = c.blob;
  if (c.mediaId) src.mediaId = c.mediaId;
  if (c.servidor) src.servidor = c.servidor;
  if (c.stem) src.stem = c.stem;
  if (c.faixaSemVoz) src.faixaSemVoz = c.faixaSemVoz;
  return src;
}

/** The source to process: always the original, so a new treatment never stacks on a previous one. */
export function untreatedSource(c: EditorClip): EditorClip {
  return c.original ? { ...stripSource(c), ...c.original } : c;
}

function stripSource(c: EditorClip): EditorClip {
  const { blob: _b, mediaId: _m, servidor: _s, stem: _st, faixaSemVoz: _f, ...rest } = c;
  return rest as EditorClip;
}

export interface EditorTrack {
  id: string;
  tipo: TrackKind;
  nome: string;
  volume: number;
  grave: number;
  agudo: number;
  mudo: boolean;
  oculto?: boolean;
  originalVideo?: boolean;
  clips: EditorClip[];
}

export interface EditorProject {
  id: string;
  modulo: EditorModule;
  alvoId: string;
  nome: string;
  largura: number;
  altura: number;
  duracao: number;
  criadoEm: number;
  atualizadoEm: number;
  tracks: EditorTrack[];
  videoDirty?: boolean;
  videoRevision?: string;
  /** Requested whole-video look and the look already baked into the saved video. */
  efeitosVideo?: import('./videoEffects').VideoEffects;
  efeitosAplicados?: import('./videoEffects').VideoEffects;
  /** Editable narration script written in the editor's Narração panel. */
  narracaoRoteiro?: string;
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

function track(tipo: TrackKind, nome: string, clips: EditorClip[] = []): EditorTrack {
  return { id: createId(), tipo, nome, volume: 1, grave: 0, agudo: 0, mudo: false, clips };
}

export function clipUrl(clip: EditorClip) {
  if (!clip.mediaId) return "";
  return `${resolveRenderBase(getStudioSettings().servidor || clip.servidor)}/media/${clip.mediaId}/audio?stem=${clip.stem === "instrumental" ? "instrumental" : "original"}`;
}

// Find the editor from JSON only, then download media for that single editor.
export async function getEditor(modulo: EditorModule, alvoId: string, onProgress?: (p: LoadProgress) => void) {
  const meta = (await listCloudMetadata<Pick<EditorProject,'id'|'modulo'|'alvoId'>>("editor")).find((p)=>p.modulo===modulo && p.alvoId===alvoId);
  return meta ? getCloud<EditorProject>("editor", meta.id, onProgress) : null;
}

export async function saveEditor(project: EditorProject) {
  project.atualizadoEm = Date.now();
  await saveCloud("editor",project.id,project.nome,project);
}

export async function getOrCreateEditor(modulo: EditorModule, alvoId: string, rebuild = false, onProgress?: (p: LoadProgress) => void): Promise<EditorProject> {
  const overlayMeta=modulo==='overlay'?(await listCloudMetadata<Pick<OverlayProject,'id'|'videoRevision'>>('overlay')).find(o=>o.id===alvoId):undefined;
  const saved = await getEditor(modulo, alvoId, onProgress);
  if (saved && !rebuild && (modulo!=='overlay'||saved.videoRevision===overlayMeta?.videoRevision)) return saved;
  const overlay=modulo==='overlay'?await getOverlay(alvoId,onProgress):null;
  let nome: string, largura: number, altura: number, duracao: number;
  let eventos: { t: number; tipo: string }[] = [];
  let narration: Blob | undefined;
  if (modulo === "motion") {
    const p = await getProject(alvoId);
    if (!p) throw new Error("Projeto Motion não encontrado");
    const scenes = p.cenas.filter((c) => c.html);
    if (!scenes.length) throw new Error("Gere a prévia antes de abrir o editor");
    nome = p.config.nome; largura = p.config.largura; altura = p.config.altura;
    duracao = scenes.reduce((sum, c) => sum + c.duracao, 0);
    if (p.config.voz) narration = p.narracaoAudio;
    if (p.config.sons) {
      let t = 0;
      for (const cena of scenes) {
        eventos.push(...(cena.sons ?? []).map((s) => ({ t: t + s.t, tipo: s.tipo })));
        t += cena.duracao;
      }
    }
  } else {
    const p = overlay;
    if (!p) throw new Error("Projeto Overlay não encontrado");
    // Uploaded overlays may enter the editor before generation to run intelligent cuts.
    nome = p.nome; largura = p.largura; altura = p.altura; duracao = p.duracao;
    if (p.sons) eventos = p.overlays.flatMap((o) => (o.sons ?? []).map((s) => ({ t: o.inicio + s.t, tipo: s.tipo })));
  }
  const tracks = [track("video", "Vídeo principal")];
  if (modulo === 'overlay') {
    const p = overlay;
    if (p) {
      if (p.originalVideo)
      tracks.unshift({ ...track('video', 'Original preservado'), mudo: true, oculto: true, originalVideo: true });
      const edited = tracks.find(t => !t.originalVideo);
      if (edited) {
        edited.nome = 'Vídeo editado';
        let offset=0;
        const lengths=p.cutRanges?.map(r=>r.duracaoEditada??r.fim-r.inicio)??[duracao];
        edited.clips=lengths.map((length,i)=>{const inicio=offset;offset+=length;return {id:createId(),assetId:p.id,nome:`Trecho ${i+1}`,inicio,offset:inicio,duracao:length,sourceDuration:duracao,volume:1,grave:0,agudo:0,videoParts:[{offset:inicio,duration:length,speed:1}]};});
      }
    }
  }
  if (eventos.length) {
    const blob = await renderSfxWav(eventos, duracao);
    tracks.push(track("efeitos", "Efeitos sonoros", [{
      id: createId(), assetId: createId(), nome: "Efeitos criados pela IA",
      inicio: 0, offset: 0, duracao, sourceDuration: duracao, volume: 1, grave: 0, agudo: 0, blob,
    }]));
  } else tracks.push(track("efeitos", "Efeitos sonoros"));
  tracks.push(track("musica", "Música"), track("gravacao", "Gravações"));
  if (narration) tracks.push(track('audio', 'Narração ElevenLabs', [{
    id: createId(), assetId: createId(), nome: 'Fala completa', inicio: 0, offset: 0, duracao,
    sourceDuration: duracao, volume: 1, grave: 0, agudo: 0, blob: narration,
  }]));
  const editor: EditorProject = {
    id: saved?.id ?? createId(), modulo, alvoId, nome, largura, altura, duracao,
    criadoEm: Date.now(), atualizadoEm: Date.now(), tracks,
    ...(overlay?.videoRevision?{videoRevision:overlay.videoRevision}:{}),
  };
  await saveEditor(editor);
  return editor;
}

export function addClip(project: EditorProject, input: {
  nome: string; sourceDuration: number; inicio?: number; blob?: Blob; mediaId?: string;
  servidor?: string; stem?: AudioStem; tipo?: Exclude<TrackKind, "video">; novaFaixa?: boolean;
}): EditorProject {
  const inicio = clamp(input.inicio ?? 0, 0, Math.max(0, project.duracao - 0.1));
  const duracao = Math.min(input.sourceDuration, project.duracao - inicio);
  if (!Number.isFinite(duracao) || duracao < 0.1) throw new Error("O áudio precisa ter pelo menos 0,1 segundo dentro do vídeo");
  const clip: EditorClip = {
    id: createId(), assetId: createId(), nome: input.nome || "Áudio",
    inicio, offset: 0, duracao, sourceDuration: input.sourceDuration,
    volume: 1, grave: 0, agudo: 0,
    ...(input.blob ? { blob: input.blob } : {}),
    ...(input.mediaId ? { mediaId: input.mediaId } : {}),
    ...(input.servidor ? { servidor: input.servidor } : {}),
    ...(input.stem ? { stem: input.stem } : {}),
  };
  const tracks = project.tracks.map((t) => ({ ...t, clips: [...t.clips] }));
  if (input.novaFaixa) tracks.push(track(input.tipo ?? "audio", clip.nome, [clip]));
  else {
    let target = tracks.find((t) => t.tipo === (input.tipo ?? "audio"));
    if (!target) { target = track(input.tipo ?? "audio", input.tipo === "gravacao" ? "Gravações" : "Áudios"); tracks.push(target); }
    target.clips.push(clip);
  }
  return { ...project, tracks };
}

function replaceClip(project: EditorProject, id: string, replace: (clip: EditorClip) => EditorClip): EditorProject {
  return { ...project, tracks: project.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => c.id === id ? replace(c) : c) })) };
}

export function updateClip(project: EditorProject, id: string, patch: Partial<Pick<EditorClip, "volume" | "grave" | "agudo" | "nome" | "stem">>): EditorProject {
  return replaceClip(project, id, (c) => ({ ...c, ...patch,
    volume: clamp(patch.volume ?? c.volume, 0, 2), grave: clamp(patch.grave ?? c.grave, -12, 12), agudo: clamp(patch.agudo ?? c.agudo, -12, 12) }));
}

/** Swaps a clip's audio for a processed copy of the same source (same timing), e.g. noise removal. */
export function replaceClipAudio(project: EditorProject, id: string, blob: Blob, tratamento?: AudioTreatment): EditorProject {
  return replaceClip(project, id, (c) => {
    const { tratadoGuardado: _t, ...rest } = stripSource(c);
    return { ...rest, original: c.original ?? sourceOf(c), assetId: createId(), blob, ruidoRemovido: true, ...(tratamento ? { tratamento } : {}) };
  });
}

/** Brings back the untouched original (same timing) and keeps the treated copy for A/B switching. */
export function restoreClipOriginal(project: EditorProject, id: string): EditorProject {
  return replaceClip(project, id, (c) => {
    if (!c.original) return c;
    const { original, tratamento, ruidoRemovido: _r, tratadoGuardado: _t, ...rest } = stripSource(c);
    void original;
    return { ...rest, ...c.original, ...(c.blob && tratamento ? { tratadoGuardado: { blob: c.blob, assetId: c.assetId, tratamento } } : {}) };
  });
}

/** Re-activates the kept treated copy without processing again. */
export function reapplyTreatment(project: EditorProject, id: string): EditorProject {
  return replaceClip(project, id, (c) => {
    const tratadoGuardado = c.tratadoGuardado;
    if (!tratadoGuardado) return c;
    const { tratadoGuardado: _g, ...rest } = stripSource(c);
    return { ...rest, original: sourceOf(c), assetId: tratadoGuardado.assetId, blob: tratadoGuardado.blob, ruidoRemovido: true, tratamento: tratadoGuardado.tratamento };
  });
}

/** Points a clip at a server media item (same timing), so vocal separation can run on uploads and recordings. */
export function attachClipMedia(project: EditorProject, id: string, mediaId: string): EditorProject {
  return replaceClip(project, id, (c) => {
    const { blob: _b, ...rest } = c;
    return { ...rest, mediaId, stem: "original" };
  });
}

export function updateTrack(project: EditorProject, id: string, patch: Partial<Pick<EditorTrack, "volume" | "grave" | "agudo" | "mudo" | "nome">>): EditorProject {
  return { ...project, tracks: project.tracks.map((t) => t.id === id ? { ...t, ...patch,
    volume: clamp(patch.volume ?? t.volume, 0, 2), grave: clamp(patch.grave ?? t.grave, -12, 12), agudo: clamp(patch.agudo ?? t.agudo, -12, 12) } : t) };
}

export function moveClipTo(project: EditorProject, id: string, inicio: number): EditorProject {
  return replaceClip(project, id, (c) => ({ ...c, inicio: clamp(inicio, 0, Math.max(0, project.duracao - c.duracao)) }));
}

export function trimClipTo(project: EditorProject, id: string, edge: "inicio" | "fim", time: number): EditorProject {
  return replaceClip(project, id, (c) => {
    if (edge === "inicio") {
      const next = clamp(time, Math.max(0, c.inicio - c.offset), c.inicio + c.duracao - 0.1);
      const delta = next - c.inicio;
      return { ...c, inicio: next, offset: c.offset + delta, duracao: c.duracao - delta };
    }
    // Free manual trimming: can shrink and grow back to the whole source, even past the video's end.
    const end = clamp(time, c.inicio + 0.1, c.inicio - c.offset + c.sourceDuration);
    return { ...c, duracao: end - c.inicio };
  });
}

/** Choose which part of the source plays (offset) and for how long, kept inside the video. */
export function setClipWindow(project: EditorProject, id: string, offset: number, duracao: number): EditorProject {
  return replaceClip(project, id, (c) => {
    const nextOffset = clamp(offset, 0, Math.max(0, c.sourceDuration - 0.1));
    const maxLen = Math.min(c.sourceDuration - nextOffset, project.duracao - c.inicio);
    return { ...c, offset: nextOffset, duracao: clamp(duracao, Math.min(0.1, maxLen), Math.max(0.1, maxLen)) };
  });
}

/** True when the clip's current window lies inside the range whose vocals were removed. */
export function vocalsRemovedFor(clip: EditorClip) {
  if (clip.stem !== "instrumental") return false;
  if (!clip.faixaSemVoz) return true;
  return clip.faixaSemVoz.inicio <= clip.offset + 0.05 && clip.faixaSemVoz.fim >= clip.offset + clip.duracao - 0.05;
}

export function splitClip(project: EditorProject, id: string, time: number): EditorProject {
  const found = project.tracks.flatMap((t) => t.clips).find((c) => c.id === id);
  if (!found || time <= found.inicio + 0.05 || time >= found.inicio + found.duracao - 0.05) return project;
  const leftDuration = time - found.inicio;
  const right: EditorClip = { ...found, id: createId(), nome: `${found.nome} (2)`, inicio: time, offset: found.offset + leftDuration, duracao: found.duracao - leftDuration };
  return { ...project, tracks: project.tracks.map((t) => ({ ...t, clips: t.clips.flatMap((c) => c.id === id ? [{ ...c, duracao: leftDuration }, right] : [c]) })) };
}

export function deleteClip(project: EditorProject, id: string): EditorProject {
  return { ...project, tracks: project.tracks.map((t) => ({ ...t, clips: t.clips.filter((c) => c.id !== id) })) };
}

export function findClip(project: EditorProject, id?: string) {
  if (!id) return undefined;
  for (const t of project.tracks) {
    const clip = t.clips.find((c) => c.id === id);
    if (clip) return { clip, track: t };
  }
  return undefined;
}

export function clipMix(clip: EditorClip, track: EditorTrack) {
  return {
    volume: clamp(clip.volume * track.volume, 0, 4),
    grave: clamp(clip.grave + track.grave, -24, 24),
    agudo: clamp(clip.agudo + track.agudo, -24, 24),
  };
}

/** Undoes a cut on an audio layer: joins a clip with the neighbour it was split from (same source, continuous). */
export function joinClip(project: EditorProject, id: string, dir: "anterior" | "proximo"): EditorProject {
  const owner = project.tracks.find((t) => t.clips.some((c) => c.id === id));
  if (!owner) return project;
  const clip = owner.clips.find((c) => c.id === id)!;
  const near = (x: number, y: number) => Math.abs(x - y) < 0.06;
  const fits = (a: EditorClip, b: EditorClip) => a.assetId === b.assetId && (a.stem ?? "original") === (b.stem ?? "original") && near(a.inicio + a.duracao, b.inicio) && near(a.offset + a.duracao, b.offset);
  const other = owner.clips.find((c) => c.id !== id && (dir === "anterior" ? fits(c, clip) : fits(clip, c)));
  if (!other) throw new Error(dir === "anterior" ? "Este trecho não foi recortado de um trecho anterior colado a ele." : "Este trecho não foi recortado de um trecho seguinte colado a ele.");
  const [a, b] = dir === "anterior" ? [other, clip] : [clip, other];
  const merged: EditorClip = { ...a, nome: a.nome.replace(/ \(2\)$/, ""), duracao: b.inicio + b.duracao - a.inicio };
  return { ...project, tracks: project.tracks.map((t) => t.id !== owner.id ? t : { ...t, clips: t.clips.flatMap((c) => c.id === b.id ? [] : c.id === a.id ? [merged] : [c]) }) };
}
