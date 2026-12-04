import { createId } from "./uuid";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { uploadSignedBlob } from "./assetUpload";
import { repositoryOwner as owner } from './repositoryOwner';

type Kind = "motion" | "overlay" | "editor" | "job";
export const REPOSITORY_CHANGED = 'motionmro:repository-changed';
function changed(kind: Kind) { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(REPOSITORY_CHANGED, { detail: kind })); }
// Every blob is private and owned by the same account as its project.
async function pack(value: unknown, prefix: string, onUpload?: (percent: number) => void): Promise<Json> {
  if (value instanceof Blob) {
    const path = `${prefix}/${createId()}`;
    const bucket = supabase.storage.from("customer-assets");
    if (onUpload) {
      const { data, error } = await bucket.createSignedUploadUrl(path);
      if (error || !data) throw error ?? new Error("Não foi possível preparar o envio do vídeo.");
      await uploadSignedBlob(data.signedUrl, value, onUpload);
    } else {
      const { error } = await bucket.upload(path, value, { contentType: value.type || "application/octet-stream" });
      if (error) throw error;
    }
    return { __asset: path, mime: value.type };
  }
  if (Array.isArray(value)) return Promise.all(value.map((v) => pack(v, prefix)));
  if (value && typeof value === "object") {
    const result: Record<string, Json> = {};
    for (const [k, v] of Object.entries(value)) if (v !== undefined) result[k] = await pack(v, prefix);
    return result;
  }
  return value === undefined ? null : value as Json;
}
export type LoadProgress = { stage: string; loaded: number; total: number; files: number; done: number };
type Tracker = { state: LoadProgress; emit: () => void };
// Streams a private file so large videos report real bytes instead of a silent wait.
async function downloadAsset(path: string, mime: string | undefined, tracker?: Tracker): Promise<Blob> {
  const bucket = supabase.storage.from("customer-assets");
  if (!tracker) {
    const { data, error } = await bucket.download(path);
    if (error || !data) throw new Error("Não foi possível recuperar o arquivo privado.");
    return data;
  }
  const { data: signed, error } = await bucket.createSignedUrl(path, 3600);
  if (error || !signed?.signedUrl) throw new Error("Não foi possível recuperar o arquivo privado.");
  const res = await fetch(signed.signedUrl);
  if (!res.ok || !res.body) throw new Error("Não foi possível recuperar o arquivo privado.");
  const size = Number(res.headers.get("content-length")) || 0;
  tracker.state.total += size; tracker.emit();
  const reader = res.body.getReader(); const parts: BlobPart[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value); tracker.state.loaded += value.byteLength; tracker.emit();
  }
  tracker.state.done += 1; tracker.emit();
  return new Blob(parts, { type: mime || res.headers.get("content-type") || "application/octet-stream" });
}
function countAssets(value: Json): number {
  if (Array.isArray(value)) return value.reduce<number>((n, v) => n + countAssets(v), 0);
  if (value && typeof value === "object") return typeof value['__asset'] === "string" ? 1 : Object.values(value).reduce<number>((n, v) => n + (v === undefined ? 0 : countAssets(v)), 0);
  return 0;
}
// Asset paths are unique per upload and never rewritten, so opening the editor after the preview reuses the downloaded video.
const assetCache = new Map<string, Promise<Blob>>();
const ASSET_CACHE_LIMIT = 4;
function cachedAsset(path: string, mime: string | undefined, tracker?: Tracker): Promise<Blob> {
  const hit = assetCache.get(path);
  if (hit) { assetCache.delete(path); assetCache.set(path, hit); return hit.then(b => { if (tracker) { tracker.state.done++; tracker.emit(); } return b; }); }
  const task = downloadAsset(path, mime, tracker);
  assetCache.set(path, task); task.catch(() => assetCache.delete(path));
  while (assetCache.size > ASSET_CACHE_LIMIT) assetCache.delete(assetCache.keys().next().value as string);
  return task;
}

// Big inline images (data URIs inside generated HTML) are stored as private blobs and referenced by
// mro-blob:// tokens, so a project's JSON stays small: 20 overlays with photos once exceeded the
// local save limit and every later save failed, losing finished overlays on reopen.
const INLINE_RE = /data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=]{2000,})/g;
const TOKEN_RE = /mro-blob:\/\/([\w\-./]+)/g;
const inlinePaths = new Map<string, string>();
const inlineData = new Map<string, Promise<string>>();
function rememberInline(dataUri: string, path: string) {
  inlinePaths.set(dataUri, path);
  while (inlinePaths.size > 400) inlinePaths.delete(inlinePaths.keys().next().value as string);
}
export async function extractInline(text: string, prefix: string): Promise<string> {
  if (text.length < 4000 || !text.includes(';base64,')) return text;
  const found = [...new Set([...text.matchAll(INLINE_RE)].map((m) => m[0]))];
  if (!found.length) return text;
  const paths = new Map<string, string>();
  for (const uri of found) {
    let path = inlinePaths.get(uri);
    if (!path) {
      const mime = uri.slice(5, uri.indexOf(';'));
      const bin = atob(uri.slice(uri.indexOf(',') + 1));
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const packed = await pack(new Blob([bytes], { type: mime }), `${prefix}/img`) as { __asset: string };
      path = packed.__asset; rememberInline(uri, path);
    }
    paths.set(uri, path);
  }
  return text.replace(INLINE_RE, (m) => `mro-blob://${paths.get(m) ?? ''}`);
}
async function inlineUri(path: string) {
  let task = inlineData.get(path);
  if (!task) {
    task = downloadAsset(path, undefined).then(async (blob) => {
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let bin = '';
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      const uri = `data:${blob.type.startsWith('image/') ? blob.type : 'image/jpeg'};base64,${btoa(bin)}`;
      rememberInline(uri, path);
      return uri;
    });
    inlineData.set(path, task); task.catch(() => inlineData.delete(path));
    while (inlineData.size > 200) inlineData.delete(inlineData.keys().next().value as string);
  }
  return task;
}
export async function restoreInline(text: string): Promise<string> {
  if (!text.includes('mro-blob://')) return text;
  const paths = [...new Set([...text.matchAll(TOKEN_RE)].map((m) => m[1]!))];
  const uris = new Map(await Promise.all(paths.map(async (p) => [p, await inlineUri(p).catch((e) => { console.warn('restore', e); return ''; })] as const)));
  return text.replace(TOKEN_RE, (m, p: string) => uris.get(p) || m);
}
/** Restores mro-blob:// tokens in every string, leaving __asset markers untouched. */
async function restoreStrings(value: unknown): Promise<unknown> {
  if (typeof value === 'string') return restoreInline(value);
  if (Array.isArray(value)) return Promise.all(value.map(restoreStrings));
  if (value && typeof value === 'object') return Object.fromEntries(await Promise.all(Object.entries(value).map(async ([k, v]) => [k, await restoreStrings(v)])));
  return value;
}
async function unpack(value: Json, tracker?: Tracker): Promise<unknown> {
  if (Array.isArray(value)) return Promise.all(value.map(v => unpack(v, tracker)));
  if (value && typeof value === "object") {
    if (typeof value['__asset'] === "string") {
      const data = await cachedAsset(value['__asset'], typeof value['mime'] === 'string' ? value['mime'] : undefined, tracker);
      blobPaths.set(data,value['__asset']);
      return data;
    }
    return Object.fromEntries(await Promise.all(Object.entries(value).filter((entry): entry is [string, Json] => entry[1] !== undefined).map(async ([k, v]) => [k, await unpack(v, tracker)])));
  }
  if (typeof value === 'string') return restoreInline(value);
  return value;
}
// Serialize writes per entity; queued edits cannot overwrite a later save.
const writes = new Map<string, Promise<void>>();
const blobPaths = new WeakMap<Blob, string>();
async function packCached(value: unknown, prefix: string, onUpload?: (percent: number) => void): Promise<Json> {
  if (value instanceof Blob) {
    const cached = blobPaths.get(value);
    if (cached) return { __asset: cached, mime: value.type };
    const packed = await pack(value, prefix, onUpload);
    if (packed && typeof packed === "object" && !Array.isArray(packed) && typeof packed['__asset'] === "string") blobPaths.set(value, packed['__asset']);
    return packed;
  }
  if (Array.isArray(value)) return Promise.all(value.map((v) => packCached(v, prefix, onUpload)));
  if (value && typeof value === "object") return Object.fromEntries(await Promise.all(Object.entries(value).filter(([,v]) => v !== undefined).map(async ([k,v]) => [k, await packCached(v,prefix,onUpload)])));
  if (typeof value === "string") return extractInline(value, prefix);
  return value === undefined ? null : value as Json;
}
export async function saveCloud(kind: Kind, id: string, name: string, value: unknown, onUpload?: (percent: number) => void) {
  const previous = writes.get(id) ?? Promise.resolve();
  const task = previous.catch(() => {}).then(async () => {
    const userId = await owner();
    const data = await packCached(value, `${userId}/${id}`, onUpload);
    const { error } = await supabase.from("customer_projects").upsert({ id, kind, name, data: data as NonNullable<Json>, user_id: userId, updated_at: new Date().toISOString() });
    if (error) throw error;
    changed(kind);
  });
  writes.set(id, task);
  try { await task; } finally { if (writes.get(id) === task) writes.delete(id); }
}
export async function getCloud<T>(kind: Kind, id: string, onProgress?: (p: LoadProgress) => void): Promise<T | null> {
  const state: LoadProgress = { stage: "Verificando sua conta…", loaded: 0, total: 0, files: 0, done: 0 };
  let last = 0;
  const emit = (force = false) => { const now = Date.now(); if (force || now - last > 150) { last = now; onProgress?.({ ...state }); } };
  emit(true);
  const userId = await owner();
  state.stage = "Abrindo o projeto…"; emit(true);
  const { data, error } = await supabase.from("customer_projects").select("data").eq("id", id).eq("kind", kind).eq("user_id", userId).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  state.files = countAssets(data.data);
  state.stage = state.files ? "Carregando vídeo e arquivos do projeto…" : "Preparando o editor…"; emit(true);
  const result = await unpack(data.data, onProgress ? { state, emit: () => emit() } : undefined) as T;
  state.stage = "Preparando o editor…"; emit(true);
  return result;
}
export async function listCloud<T>(kind: Kind): Promise<T[]> {
  const userId = await owner();
  const { data, error } = await supabase.from("customer_projects").select("data").eq("kind", kind).eq("user_id", userId).order("updated_at", { ascending: false }).limit(100);
  if (error) throw error;
  return Promise.all((data ?? []).map(async (row) => await unpack(row.data) as T));
}
/** One project's saved JSON without downloading its private media (assets stay as path markers). */
export async function getCloudJson<T>(kind: Kind, id: string): Promise<T | null> {
  const userId = await owner();
  const { data, error } = await supabase.from('customer_projects').select('data').eq('id', id).eq('kind', kind).eq('user_id', userId).maybeSingle();
  if (error) throw error;
  return data?.data ? await restoreStrings(data.data) as T : null;
}
// Histories need JSON only, not the private media referenced by that JSON.
export async function listCloudMetadata<T>(kind: Kind): Promise<T[]> {
  const userId = await owner();
  const { data, error } = await supabase.from('customer_projects').select('data').eq('kind', kind).eq('user_id', userId).order('updated_at', { ascending: false }).limit(100);
  if (error) throw error;
  return (data ?? []).map(row => row.data as T);
}
export async function deleteCloud(kind: Kind, id: string) {
  const userId = await owner();
  const { error } = await supabase.from("customer_projects").delete().eq("id", id).eq("kind", kind).eq("user_id", userId);
  if (error) throw error;
  changed(kind);
}