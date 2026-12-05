import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Project } from "./projects";

const mocks=vi.hoisted(()=>({callAgent:vi.fn(),saveProject:vi.fn(),validateSceneLayout:vi.fn(),gerarVoz:vi.fn(),ajustarVoz:vi.fn(),voiceOptions:vi.fn(),faceSceneImage:vi.fn()}));
vi.mock("./ai",()=>({callAgent:mocks.callAgent}));
vi.mock("./projects",()=>({saveProject:mocks.saveProject}));
vi.mock("./tts",()=>({gerarVoz:mocks.gerarVoz,ajustarVoz:mocks.ajustarVoz}));
vi.mock("./images.functions",()=>({findImages:vi.fn()}));
vi.mock("./voice.functions",()=>({voiceOptions:mocks.voiceOptions}));
vi.mock("./faceReference",()=>({faceSceneImage:mocks.faceSceneImage}));
vi.mock("./saas.functions",()=>({reserveGeneration:vi.fn(),completeGeneration:vi.fn()}));
vi.mock("./sceneLayout",()=>({prepareSceneHtml:(html:string)=>html,validateSceneLayout:mocks.validateSceneLayout}));
import { generateScene, runPipeline } from "./pipeline";

const makeProject=():Project=>({id:"motion",criadoEm:1,atualizadoEm:1,status:"produzindo",config:{nome:"Interno",ideia:"Oferta",duracao:4,largura:1080,altura:1920,estilo:"",paleta:"",publico:"",objetivo:"",idioma:"Português",velocidade:"Média",intensidade:"Alta"},agentes:{},log:[],cenas:[{id:"scene",titulo:"Oferta",duracao:4,textoPrincipal:"Oferta",descricaoVisual:"SVG",animacao:"Entrada",transicaoEntrada:"Fade",transicaoSaida:"Fade"}]});
beforeEach(()=>{vi.clearAllMocks();mocks.callAgent.mockResolvedValue({text:"<html><body>Oferta</body></html>"});mocks.validateSceneLayout.mockResolvedValue([]);mocks.faceSceneImage.mockResolvedValue(null);});
describe("Validated motion generation",()=>{
  it("includes the generated reference-face image in a completed saved Motion scene", async () => {
    const p=makeProject();p.direcao="Pronta";p.config.rosto=true;
    const scene=p.cenas[0];if(!scene)throw new Error("Cena ausente");
    scene.gerarComRosto="Pessoa apresentando";
    const src="data:image/jpeg;base64,aW1hZ2Vt";
    mocks.faceSceneImage.mockResolvedValue({src,width:1024,height:1536,titulo:"Rosto",credito:"IA",licenca:"Uso próprio",pagina:""});
    mocks.callAgent.mockResolvedValue({text:`<html><body><img src="${src}" /></body></html>`});
    await runPipeline(p,vi.fn());
    expect(p.status).toBe("pronto");
    expect(scene.html).toContain(src);
    expect(mocks.saveProject).toHaveBeenCalledWith(p);
    expect(mocks.callAgent.mock.calls[0]?.[0].contexto).toContain('mro-image://1');
  });
  it('retoma a cena pendente após falha sem refazer cenas aprovadas', async () => {
    const p=makeProject();p.direcao='Pronta';
    const first=p.cenas[0];if(!first)throw new Error('Cena ausente');first.html='aprovada';
    p.cenas.push({...first,id:'pending',duracao:2,html:''});first.duracao=2;
    mocks.callAgent.mockRejectedValueOnce(new Error('Conexão interrompida'));
    await runPipeline(p,vi.fn());expect(p.status).toBe('erro');expect(first.html).toBe('aprovada');
    await runPipeline(p,vi.fn());expect(p.status).toBe('pronto');
    expect(first.html).toBe('aprovada');expect(p.cenas[1]?.html).toContain('Oferta');
    expect(mocks.callAgent).toHaveBeenCalledTimes(2);
  });
  it("registra o tempo da geração atual sem contar espera desde a criação",async()=>{
    const p=makeProject();p.direcao="Pronta";const scene=p.cenas[0];if(!scene)throw new Error("Cena ausente");scene.html="pronto";
    const clock=vi.spyOn(Date,"now").mockReturnValueOnce(1000).mockReturnValue(4000);
    try{await runPipeline(p,vi.fn());expect(p.generationDurationMs).toBe(3000);}finally{clock.mockRestore();}
  });
  it("uses the same generator for one correction when layout is rejected",async()=>{
    mocks.validateSceneLayout.mockResolvedValueOnce(["Texto fora do quadro"]);
    const p=makeProject();await generateScene(p,0);
    expect(mocks.callAgent).toHaveBeenCalledTimes(2);
    expect(mocks.callAgent.mock.calls[1]?.[0]).toMatchObject({agente:"desenvolvedor",largura:1080,altura:1920});
    expect(mocks.callAgent.mock.calls[1]?.[0].contexto).toContain("Texto fora do quadro");
    expect(mocks.saveProject).toHaveBeenCalledTimes(1);
  });
  it("never saves a failed composition as a ready scene",async()=>{
    mocks.validateSceneLayout.mockResolvedValue(["Textos sobrepostos"]);
    const p=makeProject();await expect(generateScene(p,0)).rejects.toThrow("não aprovada");
    expect(p.cenas[0]?.html).toBeUndefined();
    expect(p.cenas[0]?.htmlRejeitado).toContain("<html>");
    expect(mocks.saveProject).toHaveBeenCalledTimes(1);
  });
  it("continues and finishes the Motion when the optional face image is unavailable",async()=>{
    const p=makeProject();p.direcao="Direção pronta";p.config.rosto=true;p.cenas[0]!.gerarComRosto="Apresentador em um estúdio";
    await runPipeline(p,vi.fn());
    expect(mocks.faceSceneImage).toHaveBeenCalledOnce();
    expect(mocks.callAgent).toHaveBeenCalledWith(expect.objectContaining({agente:"desenvolvedor"}),expect.anything());
    expect(p.status).toBe("pronto");
    expect(p.log.some(entry=>entry.msg.includes("continuará sem ela"))).toBe(true);
  });
  it("does not generate voice when narration is off",async()=>{
    const p=makeProject();p.direcao="Direção pronta";p.cenas[0]!.html="<html><body>Pronto</body></html>";
    await runPipeline(p,vi.fn());
    expect(p.status).toBe("pronto");
    expect(mocks.gerarVoz).not.toHaveBeenCalled();
  });
  it("creates one continuous voice and fits it to the video when narration is on",async()=>{
    const p=makeProject();p.config.voz=true;p.direcao="Direção pronta";p.narracaoTexto="Oferta especial hoje.";p.cenas[0]!.html="<html><body>Pronto</body></html>";
    mocks.voiceOptions.mockResolvedValue({configured:true});mocks.gerarVoz.mockResolvedValue(new Blob(["mp3"]));mocks.ajustarVoz.mockResolvedValue(new Blob(["wav"]));
    await runPipeline(p,vi.fn());
    expect(mocks.gerarVoz).toHaveBeenCalledTimes(1);
    expect(mocks.ajustarVoz).toHaveBeenCalledTimes(1);
    expect(p.narracaoAudio).toBeInstanceOf(Blob);
    expect(p.status).toBe("pronto");
  });
  it("stops before paid generation when narration is on but ElevenLabs is not configured",async()=>{
    const p=makeProject();p.config.voz=true;mocks.voiceOptions.mockResolvedValue({configured:false});
    await runPipeline(p,vi.fn());
    expect(p.status).toBe("erro");
    expect(mocks.callAgent).not.toHaveBeenCalled();
  });
});