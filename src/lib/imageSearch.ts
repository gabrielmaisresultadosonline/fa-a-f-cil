export interface ImageCandidate { width: number; height: number; mime: string; url: string }
export interface MotionImage { src: string; width: number; height: number; titulo: string; credito: string; licenca: string; pagina: string }
export type ImageCredit = Omit<MotionImage, 'src'>;

const ALLOWED = ['image/jpeg', 'image/png', 'image/webp'];
/** Prefer real photos that cover the frame without upscaling or extreme cropping. */
export function imageScore(c: ImageCandidate, frameW: number, frameH: number) {
  if (!ALLOWED.includes(c.mime) || c.width < 640 || c.height < 360) return -1;
  const ratio = c.width / c.height, frame = frameW / frameH;
  const crop = Math.abs(Math.log(ratio / frame));
  const resolution = Math.min(1, (c.width * c.height) / (frameW * frameH * 0.5));
  return resolution * 2 - crop;
}
export function pickImages<T extends ImageCandidate>(list: T[], frameW: number, frameH: number, max: number) {
  return list.map(c => ({ c, s: imageScore(c, frameW, frameH) })).filter(x => x.s >= 0).sort((a, b) => b.s - a.s).slice(0, max).map(x => x.c);
}
export function imageBrief(images: MotionImage[]) {
  if (!images.length) return '';
  return `\n\nIMAGENS REAIS DISPONÍVEIS (use exatamente estes endereços em <img src> ou background-image; nunca invente outros):\n${images.map((im, i) => `- mro-image://${i + 1} — ${im.width}x${im.height} (${im.width >= im.height ? 'horizontal' : 'vertical'}), assunto: ${im.titulo}`).join('\n')}\nUse pelo menos uma imagem como elemento principal da composição. Decida o papel de cada imagem: (1) FUNDO — camada position:absolute; inset:0; width:100%; height:100% com object-fit:cover (ou background-size:cover) e object-position centrado no assunto, preenchendo TODO o quadro, sem faixas vazias; com zoom/parallax, comece em scale ≥ 1.08 para nunca revelar bordas; (2) ILUSTRAÇÃO — imagem inteira visível com object-fit:contain, centralizada, ocupando 55% a 80% do quadro, dentro de moldura de destaque (borda de 2 a 6 px na cor de destaque da paleta, cantos arredondados, sombra/brilho), nunca cortada pela tela nem por textos. Não distorça imagens. Aplique efeitos escolhidos por você na timeline GSAP: zoom in/out (Ken Burns), parallax e profundidade 3D, recortes por máscara, aproximações, luz, partículas, entradas e saídas sincronizadas com a narrativa. Mantenha texto legível com véu ou gradiente sobre a imagem.`;
}
export function insertImages(html: string, images: MotionImage[]) {
  return html.replace(/mro-image:\/\/(\d+)/g, (match, n: string) => images[Number(n) - 1]?.src ?? match);
}
export const credits = (images: MotionImage[]): ImageCredit[] => images.map(({ src: _src, ...rest }) => rest);