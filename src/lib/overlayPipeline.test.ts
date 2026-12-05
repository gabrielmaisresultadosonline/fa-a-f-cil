import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OverlayProject } from "./overlays";

const mocks = vi.hoisted(() => ({ adopt: vi.fn(), callAgent: vi.fn(), saveOverlay: vi.fn(), validateSceneLayout: vi.fn(), transcribe: vi.fn(), autoCut: vi.fn(), faceSceneImage: vi.fn() }));
vi.mock('./autoCutPipeline', () => ({ autoCutOverlay: mocks.autoCut }));
vi.mock("./ai", () => ({ callAgent: mocks.callAgent }));
vi.mock("./overlays", () => ({ saveOverlay: mocks.saveOverlay, adoptSavedOverlays: mocks.adopt, restoreStoredOverlays: async () => false, overlayCount: (l: { html?: string }[]) => `${l.filter(o => o.html).length}/${l.length}` }));
vi.mock("./images.functions", () => ({ findImages: vi.fn() }));
vi.mock("./faceReference", () => ({ faceSceneImage: mocks.faceSceneImage }));
vi.mock("./transcribe", () => ({ transcribe: mocks.transcribe }));
vi.mock("./settings", () => ({ getCreds: vi.fn(), getPrecos: vi.fn() }));
vi.mock("./costs", () => ({ logCusto: vi.fn() }));
vi.mock("./saas.functions", () => ({ reserveGeneration: vi.fn(), completeGeneration: vi.fn() }));
vi.mock("./sceneLayout", () => ({ prepareSceneHtml: (html: string) => html, validateSceneLayout: mocks.validateSceneLayout }));
import { generateOverlay, runOverlayPipeline } from "./overlayPipeline";

const project = (): OverlayProject => ({
  id: "project", nome: "Organização interna", criadoEm: 1, atualizadoEm: 1,
  video: new Blob(), largura: 1080, altura: 1920, duracao: 10, sons: true,
  transcricao: [{ inicio: 0, fim: 3, texto: "Disparo em massa" }],
  overlays: [{ id: "a", inicio: 0, fim: 3, tipo: "titulo", texto: "Disparo em massa", posicao: "inferior", modo: "texto", descricao: "Destaque", camera: "punch", html: "original" }],
  status: "pronto", log: [],
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.callAgent.mockResolvedValue({ text: "generated" });
  mocks.validateSceneLayout.mockResolvedValue([]);
  mocks.faceSceneImage.mockResolvedValue(null);
});

describe("Overlay generation integration", () => {
  it("includes the reference-face image when creating or regenerating an overlay", async () => {
    const p=project();p.rosto=true;
    const overlay=p.overlays[0];if(!overlay)throw new Error("Overlay ausente");
    overlay.gerarComRosto="Pessoa apresentando";
    const src="data:image/jpeg;base64,aW1hZ2Vt";
    mocks.faceSceneImage.mockResolvedValue({src,width:1024,height:1536,titulo:"Rosto",credito:"IA",licenca:"Uso próprio",pagina:""});
    mocks.callAgent.mockResolvedValue({text:`<html><body><img src="${src}" /></body></html>`});
    await generateOverlay(p,0,"Manter rosto");
    expect(p.overlays[0]?.html).toContain(src);
    expect(mocks.saveOverlay).toHaveBeenCalledOnce();
    expect(mocks.callAgent.mock.calls[0]?.[0].contexto).toContain('mro-image://1');
  });
  it('não refaz nada quando todos os overlays já estão animados, mesmo com status antigo de erro', async () => {
    const p=project();p.status='erro';
    await runOverlayPipeline(p,vi.fn());
    expect(p.status).toBe('pronto');expect(p.overlays[0]?.html).toBe('original');
    expect(mocks.callAgent).not.toHaveBeenCalled();
  });
  it('completa os 20 overlays sem aprovação visual e preserva o overlay já salvo', async () => {
    const p=project();const first=p.overlays[0];if(!first)throw new Error('Overlay ausente');
    for(let i=1;i<20;i++)p.overlays.push({...first,id:`pending-${i}`,inicio:i,fim:i+1,html:''});
    mocks.validateSceneLayout.mockResolvedValue(['Nenhum conteúdo visível no quadro.']);
    await runOverlayPipeline(p,vi.fn());expect(p.status).toBe('pronto');expect(first.html).toBe('original');
    expect(p.overlays).toHaveLength(20);
    expect(p.overlays.slice(1).every(o=>o.html==='generated')).toBe(true);
    expect(mocks.callAgent).toHaveBeenCalledTimes(19);
    expect(mocks.validateSceneLayout).not.toHaveBeenCalled();
    await runOverlayPipeline(p,vi.fn());expect(mocks.callAgent).toHaveBeenCalledTimes(19);
    expect(mocks.autoCut).not.toHaveBeenCalled();expect(mocks.transcribe).not.toHaveBeenCalled();
  });
  it('não anima de novo overlays que outra tela já salvou durante a criação', async () => {
    const p=project();const first=p.overlays[0];if(!first)throw new Error('Overlay ausente');
    p.status='erro';
    for(let i=1;i<5;i++)p.overlays.push({...first,id:`pending-${i}`,inicio:i,fim:i+1,html:''});
    // The saved copy (editor or an earlier run) already finished overlays 1 to 3.
    mocks.adopt.mockImplementation(async (input: OverlayProject) => { input.overlays = input.overlays.map(o => ['pending-1','pending-2','pending-3'].includes(o.id) ? { ...o, html: 'salvo' } : o); });
    await runOverlayPipeline(p,vi.fn());
    expect(mocks.callAgent).toHaveBeenCalledTimes(1);
    expect(p.overlays.map(o=>o.html)).toEqual(['original','salvo','salvo','salvo','generated']);
    expect(p.status).toBe('pronto');
  });
  it('reports the original cut error even when saving its warning also loses the session', async () => {
    const p=project();p.cortesAutomaticos=true;const original=p.video,update=vi.fn();
    mocks.autoCut.mockRejectedValueOnce(new Error('Serviço local de sessão indisponível.'));
    mocks.saveOverlay.mockRejectedValueOnce(new Error('Entre na sua conta'));
    await expect(runOverlayPipeline(p,update)).resolves.toBeUndefined();
    expect(p.video).toBe(original);expect(p.status).toBe('erro');
    expect(p.log.some(entry=>entry.msg==='Serviço local de sessão indisponível.')).toBe(true);
    expect(update).toHaveBeenLastCalledWith(expect.objectContaining({status:'erro'}));
    expect(mocks.callAgent).not.toHaveBeenCalled();
  });
  it('stops after cuts until explicit review confirmation, then passes edited timing to overlays', async () => {
    const p = project(); p.cortesAutomaticos = true;
    const original = p.video;
    mocks.autoCut.mockImplementationOnce(async (input: OverlayProject) => {
      input.originalVideo = input.video; input.video = new Blob(['edited']); input.duracao = 2;
      input.transcricao = [{ inicio: 0.12, fim: 1.8, texto: 'Conclusão.' }]; input.overlays = []; input.cortesAutomaticos = false;
    });
    mocks.callAgent.mockResolvedValueOnce({ text: JSON.stringify({ estilo: 'Contraste', overlays: [] }) });
    await runOverlayPipeline(p, vi.fn());
    expect(mocks.autoCut).toHaveBeenCalledOnce();
    expect(p.awaitingReview).toBe(true);expect(p.status).toBe('rascunho');expect(mocks.callAgent).not.toHaveBeenCalled();
    await runOverlayPipeline(p,vi.fn());expect(mocks.callAgent).not.toHaveBeenCalled();
    p.awaitingReview=false;await runOverlayPipeline(p,vi.fn());
    expect(mocks.autoCut.mock.invocationCallOrder[0]).toBeLessThan(mocks.callAgent.mock.invocationCallOrder[0] ?? 0);
    expect(mocks.callAgent.mock.calls[0]?.[0].contexto).toContain('[0.12-1.8] Conclusão.');
    expect(p.originalVideo).toBe(original); expect(p.duracao).toBe(2); expect(p.status).toBe('pronto');
  });
  it('interruption preserves original and prevents overlay generation', async () => {
    const p = project(); p.cortesAutomaticos = true;
    const original = p.video, controller = new AbortController();
    mocks.autoCut.mockImplementationOnce(async () => { controller.abort(); controller.signal.throwIfAborted(); });
    await runOverlayPipeline(p, vi.fn(), controller.signal);
    expect(p.video).toBe(original); expect(p.status).toBe('rascunho'); expect(mocks.callAgent).not.toHaveBeenCalled();
  });
  it("regenerates legacy highlights with the new direction and saves for customer review", async () => {
    const p = project();
    await generateOverlay(p, 0);
    const call = mocks.callAgent.mock.calls[0]?.[0] as { contexto: string } | undefined;
    const serialized = call?.contexto.split("\n").slice(3).join("\n") ?? "";
    const sent = JSON.parse(serialized) as { posicao: string; modo: string };
    expect(sent).toMatchObject({ posicao: "centro", modo: "escurecido" });
    expect(p.overlays[0]).toMatchObject({ posicao: "centro", modo: "escurecido", html: "generated" });
    expect(mocks.saveOverlay).toHaveBeenCalledTimes(1);
  });

  it("continues and saves the overlay when the optional face image is unavailable", async () => {
    const p = project(); p.rosto = true; p.overlays[0]!.gerarComRosto = "Apresentador em um estúdio";
    await generateOverlay(p, 0);
    expect(mocks.faceSceneImage).toHaveBeenCalledOnce();
    expect(mocks.callAgent).toHaveBeenCalledWith(expect.objectContaining({ agente: "overlay_dev" }), expect.anything());
    expect(p.overlays[0]?.html).toBe("generated");
    expect(mocks.saveOverlay).toHaveBeenCalledOnce();
    expect(p.log.some(entry => entry.msg.includes("continuará sem ela"))).toBe(true);
  });

  it("keeps an existing overlay unchanged if the provider fails", async () => {
    mocks.callAgent.mockRejectedValueOnce(new Error('Conexão indisponível'));
    const p = project();
    await expect(generateOverlay(p, 0)).rejects.toThrow("Conexão indisponível");
    expect(p.overlays[0]).toMatchObject({ posicao: "inferior", modo: "texto", html: "original" });
    expect(mocks.saveOverlay).not.toHaveBeenCalled();
    expect(mocks.callAgent).toHaveBeenCalledTimes(1);
  });

  it("does not regenerate saved HTML merely by resuming an already completed project", async () => {
    const p = project();
    await runOverlayPipeline(p, vi.fn());
    expect(mocks.callAgent).not.toHaveBeenCalled();
    expect(p.overlays[0]).toMatchObject({ posicao: "inferior", modo: "texto", html: "original" });
    expect(p.status).toBe("pronto");
  });

  it("passes the normalized plan through generation and saves the complete ready project", async () => {
    const p = project();
    p.overlays = [];
    const base = { tipo: "titulo", texto: "Disparo em massa", posicao: "inferior", modo: "texto", descricao: "Destaque", camera: "punch", sons: [] };
    mocks.callAgent.mockResolvedValueOnce({ text: JSON.stringify({ estilo: "Contraste", overlays: [{ ...base, inicio: 0, fim: 3 }, { ...base, inicio: 5, fim: 8 }] }) });
    await runOverlayPipeline(p, vi.fn());
    expect(p.status).toBe("pronto");
    expect(p.overlays.map((item) => ({ posicao: item.posicao, modo: item.modo, inicio: item.inicio, fim: item.fim }))).toEqual([
      { posicao: "centro", modo: "escurecido", inicio: 0, fim: 3 },
      { posicao: "centro", modo: "tela-cheia", inicio: 5, fim: 8 },
    ]);
    expect(p.overlays.every((item) => item.html === "generated")).toBe(true);
    expect(mocks.callAgent).toHaveBeenCalledTimes(3);
  });
  it("registra o tempo real da produção atual do Overlay",async()=>{
    const p=project();if(p.overlays[0])p.overlays[0].html="";const clock=vi.spyOn(Date,"now").mockReturnValueOnce(1000).mockReturnValue(6000);
    try{await runOverlayPipeline(p,vi.fn());expect(p.status).toBe("pronto");expect(p.generationDurationMs).toBe(5000);}finally{clock.mockRestore();}
  });

  it("sends saved color observations to planning and every animation without the project name", async () => {
    const p = project();
    p.observacoes = "Usar verde e branco e títulos fortes.";
    p.overlays = [];
    mocks.callAgent.mockResolvedValueOnce({ text: JSON.stringify({ estilo: "Contraste", overlays: [{ inicio: 0, fim: 3, tipo: "titulo", texto: "Disparo em massa", posicao: "centro", modo: "escurecido", descricao: "Destaque", camera: "punch" }] }) });
    await runOverlayPipeline(p, vi.fn());
    expect(p.status).toBe("pronto");
    expect(mocks.callAgent).toHaveBeenCalledTimes(2);
    for (const call of mocks.callAgent.mock.calls) {
      const request = call[0] as { contexto: string };
      expect(request.contexto).toContain("Usar verde e branco e títulos fortes.");
      expect(request.contexto).not.toContain(p.nome);
    }
    expect(mocks.saveOverlay).toHaveBeenLastCalledWith(expect.objectContaining({ observacoes: "Usar verde e branco e títulos fortes." }), undefined, expect.anything());
  });

  it("keeps original observations and adjustments without automatic layout repair", async () => {
    const p = project();
    p.observacoes = "Usar verde e branco.";
    mocks.validateSceneLayout.mockResolvedValueOnce(["Texto fora do quadro"]).mockResolvedValueOnce([]);
    await generateOverlay(p, 0, "Título maior");
    expect(mocks.callAgent).toHaveBeenCalledTimes(1);
    expect(mocks.validateSceneLayout).not.toHaveBeenCalled();
    for (const call of mocks.callAgent.mock.calls) {
      const request = call[0] as { contexto: string };
      expect(request.contexto).toContain("Usar verde e branco.");
      expect(request.contexto).toContain("Título maior");
    }
  });

  it("reports completed regeneration stages and waits for saving before 100 percent", async () => {
    const progress = vi.fn();
    let finishSave: (() => void) | undefined;
    mocks.saveOverlay.mockImplementationOnce(() => new Promise<void>((resolve) => { finishSave = resolve; }));
    const promise = generateOverlay(project(), 0, undefined, false, progress);
    await vi.waitFor(() => expect(progress).toHaveBeenLastCalledWith({ percent: 90, stage: "Salvando overlay…" }));
    expect(progress.mock.calls.map((call) => call[0].percent)).toEqual([0, 15, 90]);
    if (!finishSave) throw new Error("Save not started");
    finishSave();
    await promise;
    expect(progress).toHaveBeenLastCalledWith({ percent: 100, stage: "Overlay atualizado" });
  });

  it("saves regeneration without visual rejection or extra provider calls", async () => {
    const progress = vi.fn();
    mocks.validateSceneLayout.mockResolvedValue(["Texto fora do quadro"]);
    const p=project();
    await generateOverlay(p, 0, undefined, false, progress);
    expect(progress.mock.calls.map((call) => call[0].percent)).toEqual([0, 15, 90, 100]);
    expect(p.overlays[0]?.html).toBe('generated');
    expect(mocks.saveOverlay).toHaveBeenCalledOnce();
    expect(mocks.callAgent).toHaveBeenCalledOnce();
    expect(mocks.validateSceneLayout).not.toHaveBeenCalled();
  });
});