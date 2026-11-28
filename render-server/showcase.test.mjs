import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Showcase } from "./showcase.mjs";

const id = "11111111-1111-4111-8111-111111111111";
test("vídeo oculto ou removido no admin não é servido", async () => {
  process.env.AUTH_URL = "http://db"; process.env.AUTH_PUBLISHABLE_KEY = "k";
  const s = new Showcase(await mkdtemp(join(tmpdir(), "sc-"))); await s.init();
  await writeFile(s.file(id), "mp4");
  let rows = [{ id }];
  globalThis.fetch = async () => new Response(JSON.stringify(rows));
  assert.equal(await s.isVisible(id), true);
  rows = []; // banco não lista: oculto ou removido
  assert.equal(await s.isVisible(id), false);
});
