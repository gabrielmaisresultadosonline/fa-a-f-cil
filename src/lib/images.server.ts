import { pickImages, type MotionImage } from './imageSearch';

const UA = 'MotionMRO/1.0 (motionmro.com.br; video studio)';
type Page = { title: string; imageinfo?: { thumburl?: string; thumbwidth?: number; thumbheight?: number; mime: string; descriptionurl: string; extmetadata?: Record<string, { value?: string }> }[] };
const strip = (v?: string) => (v ?? '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().slice(0, 160);

/** Wikimedia Commons: freely licensed real images with attribution metadata. */
export async function searchCommons(query: string, frameW: number, frameH: number, max: number): Promise<MotionImage[]> {
  const url = new URL('https://commons.wikimedia.org/w/api.php');
  Object.entries({ action: 'query', format: 'json', generator: 'search', gsrnamespace: '6', gsrlimit: '20', gsrsearch: `${query} filetype:bitmap`, prop: 'imageinfo', iiprop: 'url|mime|extmetadata', iiurlwidth: '1600' }).forEach(([k, v]) => url.searchParams.set(k, v));
  const response = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(12000) });
  if (!response.ok) { console.error('Busca de imagens falhou', response.status); return []; }
  const pages = Object.values(((await response.json()) as { query?: { pages?: Record<string, Page> } }).query?.pages ?? {});
  const candidates = pages.flatMap(p => {
    const info = p.imageinfo?.[0];
    if (!info?.thumburl || !info.thumbwidth || !info.thumbheight) return [];
    const meta = info.extmetadata ?? {};
    return [{ url: info.thumburl, width: info.thumbwidth, height: info.thumbheight, mime: info.mime, titulo: strip(meta['ObjectName']?.value) || p.title.replace(/^File:|\.\w+$/g, ''), credito: strip(meta['Artist']?.value) || 'Wikimedia Commons', licenca: strip(meta['LicenseShortName']?.value) || 'ver página', pagina: info.descriptionurl }];
  });
  const chosen = pickImages(candidates, frameW, frameH, max);
  const images = await Promise.all(chosen.map(async c => {
    try {
      const r = await fetch(c.url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) });
      const length = Number(r.headers.get('content-length') || 0);
      if (!r.ok || length > 3_000_000) return null;
      const bytes = await r.arrayBuffer();
      if (bytes.byteLength > 3_000_000) return null;
      const type = r.headers.get('content-type')?.split(';')[0] || c.mime;
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(type)) return null;
      return { src: `data:${type};base64,${Buffer.from(bytes).toString('base64')}`, width: c.width, height: c.height, titulo: c.titulo, credito: c.credito, licenca: c.licenca, pagina: c.pagina };
    } catch { return null; }
  }));
  return images.filter((x): x is MotionImage => !!x);
}