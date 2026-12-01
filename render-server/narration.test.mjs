import { test } from 'node:test';
import assert from 'node:assert/strict';
import { narrationFilter } from './narration.mjs';
test('slows a short narration gently, then pads to the full video', () => { assert.match(narrationFilter(20, 30), /atempo=0\.850,apad,atrim=duration=30/); assert.match(narrationFilter(27, 30), /atempo=0\.9[0-9]+,apad/); });
test('gently speeds a slightly long narration instead of cutting words', () => { assert.match(narrationFilter(31, 30), /atempo=1\.0/); });
test('rejects narration that would need unnatural speed', () => { assert.throws(() => narrationFilter(45, 30), /longa/); });