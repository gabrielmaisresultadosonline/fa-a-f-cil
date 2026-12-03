import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderDimensions, normalizationFilter, encodingProgress } from './render-profile.mjs';

test('YouTube 4K exports at maximum 1920x1080', () => {
  assert.deepEqual(renderDimensions(3840, 2160), { largura: 1920, altura: 1080 });
});
test('Stories 4K stays portrait at maximum 1080x1920', () => {
  assert.deepEqual(renderDimensions(2160, 3840), { largura: 1080, altura: 1920 });
});
test('HD sources are not enlarged to Full HD', () => {
  assert.deepEqual(renderDimensions(1280, 720), { largura: 1280, altura: 720 });
});
test('square and ultrawide formats retain their aspect within Full HD bounds', () => {
  assert.deepEqual(renderDimensions(2160, 2160), { largura: 1080, altura: 1080 });
  assert.deepEqual(renderDimensions(3840, 1600), { largura: 1920, altura: 800 });
});
test('input is reduced before frame normalization and zero alignment', () => {
  assert.equal(normalizationFilter({ largura: 2160, altura: 3840, fps: 30 }), 'scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1,fps=30:start_time=0,setpts=N/(30*TB)');
});
test('encoding percentage comes from measured time, handles split output and never reaches completion', () => {
  const values = [];
  const consume = encodingProgress(120, 90, 9, (pct) => values.push(pct), 'MP4');
  consume('out_time_'); consume('us=60000000\r\nout_time_us=120000000\n');
  assert.deepEqual(values, [94.5, 99]);
});