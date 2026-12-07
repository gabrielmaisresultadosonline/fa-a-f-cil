import { createHash } from "node:crypto";
import { readFile, writeFile, rename } from "node:fs/promises";

/** Finished stages leave a keyed marker so a retried or recovered job reuses them instead of starting over. */
export const stageKey = (...parts) => createHash("sha1").update(JSON.stringify(parts)).digest("hex");
export const stageDone = (marker, key) => readFile(marker, "utf8").then((saved) => saved === key, () => false);
export async function markStage(marker, key) {
  await writeFile(`${marker}.tmp`, key);
  await rename(`${marker}.tmp`, marker);
}

export const HYPERFRAMES_ATTEMPTS = Math.max(1, Math.min(20, Number(process.env.HYPERFRAMES_ATTEMPTS) || 5));
const defaultDelay = (attempt) => Math.min(60000, 10000 * 2 ** (attempt - 1));
const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** HyperFrames is the only final engine: wait and try again; never switch engines. */
export async function retryHyperFrames(task, { attempts = HYPERFRAMES_ATTEMPTS, delay = defaultDelay, sleep = defaultSleep, onRetry } = {}) {
  let last;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try { return await task(attempt); }
    catch (error) {
      last = error;
      if (attempt >= attempts) break;
      const wait = delay(attempt);
      onRetry?.(attempt + 1, attempts, wait, error);
      await sleep(wait);
    }
  }
  const detail = String(last?.message || last).slice(-600);
  throw new Error(`O HyperFrames não concluiu após ${attempts} tentativas. Use "Tentar novamente": as camadas já prontas são reaproveitadas.\n${detail}`);
}
