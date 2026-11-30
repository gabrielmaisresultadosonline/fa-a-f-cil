import { describe, expect, it } from 'vitest';
import { imageScore, insertImages, pickImages } from './imageSearch';
describe('image selection', () => {
  it('prefers an image matching a vertical frame over a wide one', () => {
    const list = [{ url: 'wide', width: 1600, height: 600, mime: 'image/jpeg' }, { url: 'tall', width: 1080, height: 1600, mime: 'image/jpeg' }];
    expect(pickImages(list, 1080, 1920, 1)[0]?.url).toBe('tall');
  });
  it('rejects tiny or unsupported images', () => {
    expect(imageScore({ url: 'x', width: 300, height: 200, mime: 'image/jpeg' }, 1920, 1080)).toBe(-1);
    expect(imageScore({ url: 'x', width: 1600, height: 900, mime: 'image/svg+xml' }, 1920, 1080)).toBe(-1);
  });
  it('replaces only known placeholders', () => {
    const img = { src: 'data:image/jpeg;base64,AA', width: 1, height: 1, titulo: '', credito: '', licenca: '', pagina: '' };
    expect(insertImages('<img src="mro-image://1"><img src="mro-image://2">', [img])).toBe('<img src="data:image/jpeg;base64,AA"><img src="mro-image://2">');
  });
});