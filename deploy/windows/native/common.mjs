// Native Windows runtime helpers. Node-only; never import from src/.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
export const state = process.env.MRO_STATE_DIR || join(homedir(), '.local', 'share', 'motionmro');
export const nativeFile = join(state, 'native.json');
export const tools = process.env.MRO_TOOLS_DIR || join(process.env.LOCALAPPDATA || state, 'MotionMRO', 'tools');
// App and renderer use private ports: a developer server on 8080/4400 must never be proxied as the studio.
export const PORTS = { gateway: 54321, postgres: 54332, postgrest: 54333, app: 54380, render: 54340, bridge: 8085 };
export const API_URL = `http://127.0.0.1:${PORTS.gateway}`;
const b64 = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');

export function signJwt(payload, secret) {
  const head = b64({ alg: 'HS256', typ: 'JWT' }), body = b64(payload);
  return `${head}.${body}.${createHmac('sha256', secret).update(`${head}.${body}`).digest('base64url')}`;
}
export function verifyJwt(token, secret) {
  const [head, body, sig] = String(token || '').split('.');
  if (!head || !body || !sig) return null;
  const expected = Buffer.from(createHmac('sha256', secret).update(`${head}.${body}`).digest('base64url'));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const claims = JSON.parse(Buffer.from(body, 'base64url').toString());
    if (claims.exp && claims.exp * 1000 < Date.now()) return null;
    return claims;
  } catch { return null; }
}
/** Creates the machine-local secrets once; later calls keep them so sessions and data stay valid. */
export function ensureNative() {
  mkdirSync(state, { recursive: true, mode: 0o700 });
  const keyFile = join(state, 'settings-key');
  if (!existsSync(keyFile)) writeFileSync(keyFile, randomBytes(32).toString('hex'), { mode: 0o600, flag: 'wx' });
  if (existsSync(nativeFile)) return JSON.parse(readFileSync(nativeFile, 'utf8'));
  const jwtSecret = randomBytes(48).toString('hex');
  const iat = Math.floor(Date.now() / 1000), exp = iat + 60 * 60 * 24 * 365 * 20;
  const config = {
    jwtSecret,
    superPassword: randomBytes(24).toString('hex'),
    authenticatorPassword: randomBytes(24).toString('hex'),
    anon: signJwt({ iss: 'motionmro-local', role: 'anon', iat, exp }, jwtSecret),
    service: signJwt({ iss: 'motionmro-local', role: 'service_role', iat, exp }, jwtSecret),
  };
  writeFileSync(nativeFile, JSON.stringify(config), { mode: 0o600, flag: 'wx' });
  return config;
}
export function readNative() {
  if (!existsSync(nativeFile)) throw new Error('Instalação local incompleta. Execute INSTALAR novamente.');
  return JSON.parse(readFileSync(nativeFile, 'utf8'));
}
/** Same shape as the backend CLI status, so local-env.mjs validation stays the single gate. */
export function nativeStatus() {
  const c = readNative();
  return { API_URL, ANON_KEY: c.anon, SERVICE_ROLE_KEY: c.service };
}
export const bin = (name) => process.platform === 'win32' ? `${name}.exe` : name;
export const pgBin = (name) => process.env.MRO_PG_BIN ? join(process.env.MRO_PG_BIN, bin(name)) : join(tools, 'pgsql', 'bin', bin(name));
export const pgData = join(state, 'pgdata');
/** libpq reads PG* variables; other PostgreSQL installs on the PC must not redirect ours. */
/** Windows keeps one case-insensitive Path; duplicates (Path + PATH) make the child pick an arbitrary one, so the last value wins under PATH. */
export function cleanEnv(env = process.env) {
  const out = {};
  for (const [k, v] of Object.entries(env)) {
    if (/^PG/i.test(k)) continue;
    if (/^path$/i.test(k)) { delete out.PATH; out.PATH = v; continue; }
    out[k] = v;
  }
  return { ...out, PGSSLMODE: 'disable', PGGSSENCMODE: 'disable' };
}
/** PostgREST for Windows links libpq.dll and its OpenSSL/zlib DLLs, shipped only in PostgreSQL's bin folder. */
export const pgBinDir = () => process.env.MRO_PG_BIN || join(tools, 'pgsql', 'bin');
export const STATUS_DLL_NOT_FOUND = 3221225781;
