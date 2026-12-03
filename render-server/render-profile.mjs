/** Full HD ceiling without upscaling or changing the selected aspect ratio. */
export function renderDimensions(width, height) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 2 || height < 2) throw new Error('Formato de vídeo inválido');
  const landscape = width >= height;
  const scale = Math.min(1, (landscape ? 1920 : 1080) / width, (landscape ? 1080 : 1920) / height);
  return { largura: Math.max(2, Math.floor(width * scale / 2) * 2), altura: Math.max(2, Math.floor(height * scale / 2) * 2) };
}

export function normalizationFilter(m) {
  const { largura, altura } = renderDimensions(m.largura, m.altura);
  return `scale=${largura}:${altura}:force_original_aspect_ratio=increase,crop=${largura}:${altura},setsar=1,fps=${m.fps}:start_time=0,setpts=N/(${m.fps}*TB)`;
}

/** Handles split output, carriage returns and either CLI output stream. */
export function encodingProgress(duration, start, span, progress, stage) {
  let pending = '';
  return (chunk) => {
    pending += chunk;
    const lines = pending.split(/[\r\n]/); pending = lines.pop() || '';
    for (const line of lines) {
      const match = /^out_time_us=(\d+)/.exec(line);
      if (match) progress(start + span * Math.min(1, Number(match[1]) / 1e6 / duration), stage);
    }
  };
}