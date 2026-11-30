import { test } from 'node:test';
import assert from 'node:assert/strict';
import { narrationFilter } from './narration.mjs';
test('pads short narration to the full video without speeding it', () => { assert.match(narrationFilter(20, 30), /atempo=1,apad,atrim=duration=30/); });
test('gently speeds a slightly long narration instead of cutting words', () => { assert.match(narrationFilter(31, 30), /atempo=1\.0/); });
test('rejects narration that would need unnatural speed', () => { assert.throws(() => narrationFilter(45, 30), /longa/); });