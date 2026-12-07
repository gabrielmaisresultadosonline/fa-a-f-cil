import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { retryHyperFrames, stageKey, stageDone, markStage } from "./render-resume.mjs";

test("HyperFrames is retried after waiting and never replaced by another engine", async () => {
  const waits = [], notices = [];
  let calls = 0;
  const result = await retryHyperFrames(async () => { calls++; if (calls < 3) throw new Error("falhou"); return "ok"; },
    { attempts: 5, delay: (n) => n * 10, sleep: async (ms) => { waits.push(ms); }, onRetry: (next, total) => notices.push(`${next}/${total}`) });
  assert.equal(result, "ok");
  assert.equal(calls, 3);
  assert.deepEqual(waits, [10, 20]);
  assert.deepEqual(notices, ["2/5", "3/5"]);
});

test("after the last attempt the job fails with a resumable error instead of using FFmpeg", async () => {
  let calls = 0;
  await assert.rejects(retryHyperFrames(async () => { calls++; throw new Error("npx saiu com código 1"); }, { attempts: 3, sleep: async () => {} }),
    /HyperFrames não concluiu após 3 tentativas[\s\S]*npx saiu com código 1/);
  assert.equal(calls, 3);
});

test("a finished stage is reused only while its inputs are unchanged", async () => {
  const dir = await mkdtemp(join(tmpdir(), "resume-"));
  try {
    const marker = join(dir, "ov0.done"), key = stageKey("<div>a</div>", 0, 2, 1080, 1920, 30);
    assert.equal(await stageDone(marker, key), false);
    await markStage(marker, key);
    assert.equal(await stageDone(marker, key), true);
    assert.equal(await stageDone(marker, stageKey("<div>b</div>", 0, 2, 1080, 1920, 30)), false);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
