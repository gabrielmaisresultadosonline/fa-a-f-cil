import { renderFetch } from "./renderAuth";
import { servidorUrl } from "./serverRender";
import { saveOverlay, type OverlayProject } from "./overlays";
import { saveEditor, type EditorProject } from "./editor";
import { videoAssembly, retimeVideoSpeech } from "./videoEdits";
import { createId } from "./uuid";

/** Bake only completed local edits; generation and rendering consume this same saved MP4. */
export async function finalizeVideo(
  editor: EditorProject,
  p: OverlayProject,
  signal: AbortSignal,
  onProgress: (n: number) => void,
) {
  if (!editor.videoDirty) return { editor, overlay: p };
  const parts = videoAssembly(editor);
  if (!parts.length) throw new Error("Não há trechos de vídeo.");
  const form = new FormData();
  form.append("video", p.video, "video.mp4");
  form.append(
    "cuts",
    JSON.stringify(
      parts.map((part) => ({
        inicio: part.offset,
        fim: part.offset + part.duration,
        speed: part.speed,
      })),
    ),
  );
  const response = await renderFetch(`${servidorUrl()}/media/autocut`, {
    method: "POST",
    body: form,
    signal,
  });
  const start = (await response.json()) as { tarefa?: string; erro?: string };
  if (!response.ok || !start.tarefa)
    throw new Error(start.erro ?? "Não foi possível aplicar a edição.");
  const url = `${servidorUrl()}/media/autocut/${start.tarefa}`;
  const cancel = () => {
    void renderFetch(url, { method: "DELETE" }).catch(() => {});
  };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    for (;;) {
      signal.throwIfAborted();
      const status = await renderFetch(url, { signal });
      const data = (await status.json()) as {
        fase: string;
        progresso: number;
        erro?: string;
        duracao?: number;
        durations?: number[];
      };
      if (!status.ok || data.erro) throw new Error(data.erro ?? "Não foi possível montar o vídeo.");
      onProgress(Math.min(95, data.progresso));
      if (data.fase === "concluido") {
        if (
          !data.durations ||
          data.durations.length !== parts.length ||
          data.durations.some((n) => !Number.isFinite(n) || n <= 0) ||
          !data.duracao
        )
          throw new Error("A montagem não confirmou os tempos.");
        const output = await renderFetch(`${url}/video`, { signal });
        if (!output.ok) throw new Error("Não foi possível abrir o vídeo montado.");
        const video = await output.blob();
        signal.throwIfAborted();
        const next: OverlayProject = {
          ...p,
          videoRevision: createId(),
          originalVideo: p.originalVideo ?? p.video,
          originalDuration: p.originalDuration ?? p.duracao,
          originalTranscricao: p.originalTranscricao ?? p.transcricao ?? [],
          video,
          duracao: data.duracao,
          transcricao: retimeVideoSpeech(p.transcricao ?? [], parts, data.durations),
          overlays: [],
          cutRanges: [],
          awaitingReview: true,
          status: "rascunho",
        };
        await saveOverlay(next);
        let index = 0,
          elapsed = 0;
        const updated: EditorProject = {
          ...editor,
          ...(next.videoRevision ? { videoRevision: next.videoRevision } : {}),
          videoDirty: false,
          duracao: data.duracao,
          tracks: editor.tracks.map((t) =>
            t.tipo === "video" && !t.originalVideo
              ? {
                  ...t,
                  clips: t.clips.map((c) => {
                    const durations =
                      data.durations?.slice(index, index + (c.videoParts?.length ?? 1)) ?? [];
                    index += c.videoParts?.length ?? 1;
                    const duracao = durations.reduce((n, d) => n + d, 0),
                      offset = elapsed;
                    elapsed += duracao;
                    return {
                      ...c,
                      inicio: offset,
                      offset,
                      duracao,
                      sourceDuration: data.duracao ?? elapsed,
                      videoParts: [{ offset, duration: duracao, speed: 1 }],
                    };
                  }),
                }
              : t,
          ),
        };
        await saveEditor(updated);
        onProgress(100);
        return { editor: updated, overlay: next };
      }
      await new Promise((resolve) => setTimeout(resolve, 700));
    }
  } finally {
    signal.removeEventListener("abort", cancel);
  }
}
