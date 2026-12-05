// Entry/exit animations baked per assembled part. IDs mirror src/lib/videoTransitions.ts.
export const TRANSITION_IDS = ['dissolver', 'branco', 'flash', 'zoom_in', 'zoom_suave', 'deslizar_esquerda', 'deslizar_direita', 'deslizar_cima', 'deslizar_baixo', 'girar'];
export const validTransition = v => v === undefined || v === null || TRANSITION_IDS.includes(v);
const length = (id, d) => Math.max(0.05, Math.min(id === 'flash' ? 0.3 : 0.8, d / 2));
const n = x => x.toFixed(3);

/** Filter fragment (appended to a -vf chain) for a part of output duration d and frame w×h. */
export function transitionFilter(entrada, saida, d, w, h) {
  const out = [];
  let k = 0;
  for (const [id, edge] of [[entrada, 'in'], [saida, 'out']]) {
    if (!id) continue;
    if (!TRANSITION_IDS.includes(id)) throw new Error('Transição inválida.');
    const T = length(id, d), S = Math.max(0, d - T);
    const A = edge === 'in' ? `max(0\\,1-t/${n(T)})` : `max(0\\,(t-${n(S)})/${n(T)})`;
    const Ait = A.replaceAll('t', 'it');
    const fade = (color = 'black') => `fade=t=${edge}:st=${edge === 'in' ? 0 : n(S)}:d=${n(T)}:color=${color}`;
    const dir = edge === 'in' ? 1 : -1;
    const slide = (x, y) => { k++; return `split[m${k}][b${k}];[b${k}]drawbox=c=black:t=fill[g${k}];[g${k}][m${k}]overlay=x='${x}':y='${y}':eval=frame`; };
    const zoom = `zoompan=z='1+0.3*${Ait}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${w}x${h}:fps=30`;
    if (id === 'dissolver') out.push(fade());
    else if (id === 'branco' || id === 'flash') out.push(fade('white'));
    else if (id === 'zoom_in') out.push(zoom);
    else if (id === 'zoom_suave') out.push(zoom, fade());
    else if (id === 'deslizar_esquerda') out.push(slide(`${-dir}*W*${A}`, '0'));
    else if (id === 'deslizar_direita') out.push(slide(`${dir}*W*${A}`, '0'));
    else if (id === 'deslizar_cima') out.push(slide('0', `${-dir}*H*${A}`));
    else if (id === 'deslizar_baixo') out.push(slide('0', `${dir}*H*${A}`));
    else if (id === 'girar') out.push(`rotate=a='1.5708*${A}':c=black`, fade());
  }
  return out.join(',');
}
