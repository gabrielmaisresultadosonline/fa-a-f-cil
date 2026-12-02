// Native Windows API gateway on 127.0.0.1:54321: email/password auth, private file
// storage and a REST proxy, compatible with the client SDK the app already uses.
import http from 'node:http';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readFile, writeFile, rm, stat, rename } from 'node:fs/promises';
import { randomBytes, randomUUID, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { join, dirname } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import postgres from 'postgres';
import { readNative, signJwt, verifyJwt, state, PORTS } from './common.mjs';
import { authClaims } from './session-proxy.mjs';

const scrypt = promisify(scryptCb);
const cfg = readNative();
const sql = postgres({ host: '127.0.0.1', port: PORTS.postgres, user: 'postgres', password: cfg.superPassword, database: 'postgres', ssl: false, max: 5, onnotice: () => {} });
const files = join(state, 'storage');
const SESSION_SECONDS = 3600;

const send = (res, status, body, headers = {}) => {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors, ...headers });
  res.end(body === undefined ? '' : JSON.stringify(body));
};
// Browsers reach this only through the same-origin bridge on :8085; other sites are refused.
const ORIGINS = new Set(['http://localhost:8085', 'http://127.0.0.1:8085']);
const cors = { 'Access-Control-Allow-Origin': 'http://localhost:8085', 'Vary': 'Origin', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, x-upsert, cache-control, prefer, range, accept-profile, content-profile, x-supabase-api-version', 'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,HEAD,OPTIONS', 'Access-Control-Expose-Headers': 'content-range, content-length, content-type' };
const fail = (res, status, msg, code = 'request_failed') => send(res, status, { code: status, error_code: code, msg, error: code, error_description: msg, message: msg, statusCode: String(status) });
async function readBody(req, limit = 1_000_000) {
  const chunks = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > limit) throw Object.assign(new Error('Pedido grande demais.'), { status: 413 }); chunks.push(c); }
  const text = Buffer.concat(chunks).toString();
  try { return text ? JSON.parse(text) : {}; } catch { throw Object.assign(new Error('Pedido inválido.'), { status: 400 }); }
}
async function hash(password) { const salt = randomBytes(16); return `scrypt$${salt.toString('hex')}$${(await scrypt(password, salt, 64)).toString('hex')}`; }
async function checkPassword(password, stored) {
  const [kind, salt, digest] = String(stored || '').split('$');
  if (kind !== 'scrypt' || !salt || !digest) return false;
  const got = await scrypt(String(password), Buffer.from(salt, 'hex'), 64);
  return timingSafeEqual(got, Buffer.from(digest, 'hex'));
}
function userJson(u) {
  return { id: u.id, aud: u.aud, role: u.role, email: u.email, email_confirmed_at: u.email_confirmed_at, confirmed_at: u.email_confirmed_at, last_sign_in_at: u.last_sign_in_at, app_metadata: u.raw_app_meta_data, user_metadata: u.raw_user_meta_data, identities: [], created_at: u.created_at, updated_at: u.updated_at, is_anonymous: false };
}
async function session(u) {
  const now = Math.floor(Date.now() / 1000);
  const refresh = randomBytes(32).toString('base64url');
  await sql`INSERT INTO auth.refresh_tokens(token, user_id) VALUES (${refresh}, ${u.id})`;
  await sql`DELETE FROM auth.refresh_tokens WHERE user_id = ${u.id} AND (revoked OR created_at < now() - interval '60 days')`;
  const access = signJwt({ aud: 'authenticated', exp: now + SESSION_SECONDS, iat: now, iss: 'motionmro-local', sub: u.id, email: u.email, role: 'authenticated', aal: 'aal1', session_id: randomUUID(), app_metadata: u.raw_app_meta_data, user_metadata: u.raw_user_meta_data, is_anonymous: false }, cfg.jwtSecret);
  return { access_token: access, token_type: 'bearer', expires_in: SESSION_SECONDS, expires_at: now + SESSION_SECONDS, refresh_token: refresh, user: userJson(u) };
}
function caller(req, refreshing = false) {
  const bearer = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const claims = authClaims(bearer, req.headers.apikey, token => verifyJwt(token, cfg.jwtSecret), refreshing);
  return claims || null;
}
const validEmail = (e) => typeof e === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 254;
async function createUser({ email, password, data, confirm }) {
  email = String(email || '').trim().toLowerCase();
  if (!validEmail(email)) throw Object.assign(new Error('E-mail inválido.'), { status: 400 });
  if (typeof password !== 'string' || password.length < 6) throw Object.assign(new Error('A senha precisa ter pelo menos 6 caracteres.'), { status: 422 });
  const [exists] = await sql`SELECT 1 FROM auth.users WHERE email = ${email}`;
  if (exists) throw Object.assign(new Error('User already registered'), { status: 422, code: 'user_already_exists' });
  const [u] = await sql`INSERT INTO auth.users(email, encrypted_password, email_confirmed_at, raw_user_meta_data) VALUES (${email}, ${await hash(password)}, ${confirm ? new Date() : null}, ${sql.json(data && typeof data === 'object' ? data : {})}) RETURNING *`;
  return u;
}
async function updateUser(id, d) {
  const [u] = await sql`SELECT * FROM auth.users WHERE id = ${id}`;
  if (!u) throw Object.assign(new Error('User not found'), { status: 404 });
  const password = d.password !== undefined ? (typeof d.password === 'string' && d.password.length >= 6 ? await hash(d.password) : (() => { throw Object.assign(new Error('A senha precisa ter pelo menos 6 caracteres.'), { status: 422 }); })()) : u.encrypted_password;
  const meta = d.user_metadata || d.data ? { ...u.raw_user_meta_data, ...(d.user_metadata || d.data) } : u.raw_user_meta_data;
  const email = d.email ? String(d.email).trim().toLowerCase() : u.email;
  if (!validEmail(email)) throw Object.assign(new Error('E-mail inválido.'), { status: 400 });
  const confirmed = d.email_confirm === true ? (u.email_confirmed_at || new Date()) : u.email_confirmed_at;
  const [next] = await sql`UPDATE auth.users SET email = ${email}, encrypted_password = ${password}, raw_user_meta_data = ${sql.json(meta)}, email_confirmed_at = ${confirmed}, updated_at = now() WHERE id = ${id} RETURNING *`;
  return next;
}

async function auth(req, res, path, url) {
  const who = caller(req, path === '/token' && req.method === 'POST' && url.searchParams.get('grant_type') === 'refresh_token');
  if (!who) return fail(res, 401, 'Chave de acesso inválida.', 'no_authorization');
  if (path === '/token' && req.method === 'POST') {
    const d = await readBody(req);
    if (url.searchParams.get('grant_type') === 'password') {
      const [u] = await sql`SELECT * FROM auth.users WHERE email = ${String(d.email || '').trim().toLowerCase()}`;
      if (!u || !(await checkPassword(d.password, u.encrypted_password))) return fail(res, 400, 'Invalid login credentials', 'invalid_credentials');
      if (!u.email_confirmed_at) return fail(res, 400, 'Email not confirmed', 'email_not_confirmed');
      const [fresh] = await sql`UPDATE auth.users SET last_sign_in_at = now() WHERE id = ${u.id} RETURNING *`;
      return send(res, 200, await session(fresh));
    }
    if (url.searchParams.get('grant_type') === 'refresh_token') {
      const [row] = await sql`UPDATE auth.refresh_tokens SET revoked = true WHERE token = ${String(d.refresh_token || '')} AND NOT revoked AND created_at > now() - interval '60 days' RETURNING user_id`;
      if (!row) return fail(res, 400, 'Invalid Refresh Token', 'refresh_token_not_found');
      const [u] = await sql`SELECT * FROM auth.users WHERE id = ${row.user_id}`;
      return u ? send(res, 200, await session(u)) : fail(res, 400, 'Invalid Refresh Token', 'refresh_token_not_found');
    }
    return fail(res, 400, 'Tipo de acesso não suportado.', 'unsupported_grant_type');
  }
  // Desktop accounts come only from the central MotionMRO login (bridge, service role); no local self-signup.
  if (path === '/signup') return fail(res, 403, 'Cadastre ou gerencie sua conta em https://motionmro.com.br.', 'signup_disabled');
  if (path === '/recover' || path === '/otp' || path === '/resend') { await readBody(req); return send(res, 200, {}); }
  if (path === '/settings') return send(res, 200, { external: { email: true }, disable_signup: true, mailer_autoconfirm: true });
  if (path === '/user' || path === '/logout') {
    if (who.role !== 'authenticated' || !who.sub) return fail(res, 401, 'Sessão inválida.', 'bad_jwt');
    if (path === '/logout') { await sql`UPDATE auth.refresh_tokens SET revoked = true WHERE user_id = ${who.sub}`; return send(res, 204); }
    if (req.method === 'GET') { const [u] = await sql`SELECT * FROM auth.users WHERE id = ${who.sub}`; return u ? send(res, 200, userJson(u)) : fail(res, 404, 'User not found', 'user_not_found'); }
    if (req.method === 'PUT') { const d = await readBody(req); return send(res, 200, userJson(await updateUser(who.sub, { password: d.password, data: d.data, email: d.email }))); }
  }
  if (path.startsWith('/admin/users')) {
    if (who.role !== 'service_role') return fail(res, 403, 'Acesso recusado.', 'not_admin');
    const id = path.slice('/admin/users'.length).replace(/^\//, '');
    if (!id && req.method === 'GET') {
      const filter = url.searchParams.get('filter') || '';
      const page = Math.max(1, Number(url.searchParams.get('page')) || 1), per = Math.min(1000, Math.max(1, Number(url.searchParams.get('per_page')) || 50));
      const rows = await sql`SELECT * FROM auth.users WHERE email ILIKE ${'%' + filter.replace(/[%_\\]/g, (c) => '\\' + c) + '%'} ORDER BY created_at LIMIT ${per} OFFSET ${(page - 1) * per}`;
      return send(res, 200, { users: rows.map(userJson), aud: 'authenticated' });
    }
    if (!id && req.method === 'POST') { const d = await readBody(req); return send(res, 200, userJson(await createUser({ email: d.email, password: d.password, data: d.user_metadata, confirm: d.email_confirm === true }))); }
    if (!/^[0-9a-f-]{36}$/i.test(id)) return fail(res, 404, 'User not found', 'user_not_found');
    if (req.method === 'GET') { const [u] = await sql`SELECT * FROM auth.users WHERE id = ${id}`; return u ? send(res, 200, userJson(u)) : fail(res, 404, 'User not found', 'user_not_found'); }
    if (req.method === 'PUT') return send(res, 200, userJson(await updateUser(id, await readBody(req))));
    if (req.method === 'DELETE') { await sql`DELETE FROM auth.users WHERE id = ${id}`; return send(res, 200, {}); }
  }
  return fail(res, 404, 'Recurso indisponível.', 'not_found');
}

// Object names: "<owner uuid>/..." segments of safe characters only; never "..".
function objectPath(bucket, name) {
  if (bucket !== 'customer-assets') return null;
  const parts = String(name || '').split('/');
  if (!parts.length || parts.some((p) => !p || p === '.' || p === '..' || !/^[\w.\-]+$/.test(p))) return null;
  return { name: parts.join('/'), file: join(files, bucket, ...parts), meta: join(files, '.meta', bucket, ...parts) + '.json' };
}
// Local uploads stream to disk, so large phone videos (iPhone 4K/HEVC often exceeds 1 GB) are fine.
const MAX_LOCAL_UPLOAD = 20 * 1024 * 1024 * 1024;
const allowed = (who, name) => who && (who.role === 'service_role' || (who.role === 'authenticated' && name.split('/')[0] === who.sub));
async function store(req, target, contentType) {
  await mkdir(dirname(target.file), { recursive: true }); await mkdir(dirname(target.meta), { recursive: true });
  const tmp = `${target.file}.${randomUUID()}.part`;
  let type = contentType || 'application/octet-stream';
  try {
    if (/^multipart\/form-data/i.test(req.headers['content-type'] || '')) {
      const form = await new Request('http://local/', { method: 'POST', headers: { 'content-type': req.headers['content-type'] }, body: Readable.toWeb(req), duplex: 'half' }).formData();
      const blob = [...form.values()].find((v) => typeof v === 'object');
      if (!blob) throw Object.assign(new Error('Arquivo ausente.'), { status: 400 });
      if (blob.size > MAX_LOCAL_UPLOAD) throw Object.assign(new Error('Arquivo grande demais.'), { status: 413 });
      type = blob.type || type;
      await pipeline(Readable.fromWeb(blob.stream()), createWriteStream(tmp));
    } else {
      let size = 0;
      await pipeline(req, async function* (src) { for await (const c of src) { size += c.length; if (size > MAX_LOCAL_UPLOAD) throw Object.assign(new Error('Arquivo grande demais.'), { status: 413 }); yield c; } }, createWriteStream(tmp));
    }
    await rename(tmp, target.file);
    await writeFile(target.meta, JSON.stringify({ type }));
  } catch (e) { await rm(tmp, { force: true }); throw e; }
}
async function serve(req, res, target) {
  const info = await stat(target.file).catch(() => null);
  if (!info?.isFile()) return fail(res, 404, 'Object not found', 'not_found');
  const type = await readFile(target.meta, 'utf8').then((s) => JSON.parse(s).type).catch(() => 'application/octet-stream');
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  let start = 0, end = info.size - 1, status = 200;
  if (m && (m[1] || m[2])) {
    start = m[1] ? Number(m[1]) : Math.max(0, info.size - Number(m[2]));
    end = m[1] && m[2] ? Math.min(Number(m[2]), info.size - 1) : info.size - 1;
    if (start > end) { res.writeHead(416, { 'Content-Range': `bytes */${info.size}`, ...cors }); return res.end(); }
    status = 206;
  }
  res.writeHead(status, { 'Content-Type': type, 'Content-Length': String(end - start + 1), 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, no-store', ...(status === 206 ? { 'Content-Range': `bytes ${start}-${end}/${info.size}` } : {}), ...cors });
  if (req.method === 'HEAD') return res.end();
  createReadStream(target.file, { start, end }).pipe(res);
}
async function storage(req, res, path, url) {
  const who = caller(req);
  let m;
  if ((m = /^\/object\/(upload\/)?sign\/([^/]+)\/(.+)$/.exec(path))) {
    const upload = Boolean(m[1]), target = objectPath(m[2], decodeURIComponent(m[3]));
    if (!target) return fail(res, 400, 'Caminho inválido.', 'invalid_key');
    if (req.method === 'POST' && !url.searchParams.get('token')) {
      if (!allowed(who, target.name)) return fail(res, 403, 'Acesso recusado.', 'unauthorized');
      const d = await readBody(req);
      const seconds = upload ? 7200 : Math.min(60 * 60 * 24 * 7, Math.max(1, Number(d.expiresIn) || 60));
      const token = signJwt({ url: `${m[2]}/${target.name}`, upload, exp: Math.floor(Date.now() / 1000) + seconds }, cfg.jwtSecret);
      const rel = `/object/${upload ? 'upload/' : ''}sign/${m[2]}/${target.name}?token=${token}`;
      return send(res, 200, upload ? { url: rel, token } : { signedURL: rel });
    }
    const claims = verifyJwt(url.searchParams.get('token'), cfg.jwtSecret);
    if (!claims || claims.url !== `${m[2]}/${target.name}` || Boolean(claims.upload) !== upload) return fail(res, 400, 'Assinatura inválida ou expirada.', 'invalid_signature');
    if (upload && ['PUT', 'POST'].includes(req.method)) { await store(req, target, req.headers['content-type']); return send(res, 200, { Key: `${m[2]}/${target.name}`, path: target.name }); }
    if (!upload && ['GET', 'HEAD'].includes(req.method)) return serve(req, res, target);
    return fail(res, 405, 'Método indisponível.');
  }
  if (path === '/bucket' || path.startsWith('/bucket/')) {
    if (who?.role !== 'service_role') return fail(res, 403, 'Acesso recusado.', 'unauthorized');
    if (req.method === 'POST') { await readBody(req); return send(res, 200, { name: 'customer-assets' }); }
    return send(res, 200, [{ id: 'customer-assets', name: 'customer-assets', public: false, file_size_limit: MAX_LOCAL_UPLOAD }]);
  }
  if ((m = /^\/object\/([^/]+)$/.exec(path)) && req.method === 'DELETE') {
    const d = await readBody(req), removed = [];
    for (const prefix of Array.isArray(d.prefixes) ? d.prefixes.slice(0, 1000) : []) {
      const target = objectPath(m[1], prefix);
      if (!target || !allowed(who, target.name)) continue;
      await rm(target.file, { force: true }); await rm(target.meta, { force: true }); removed.push({ name: target.name, bucket_id: m[1] });
    }
    return send(res, 200, removed);
  }
  if ((m = /^\/object\/(?:authenticated\/|public\/)?([^/]+)\/(.+)$/.exec(path))) {
    const target = objectPath(m[1], decodeURIComponent(m[2]));
    if (!target) return fail(res, 400, 'Caminho inválido.', 'invalid_key');
    if (!allowed(who, target.name)) return fail(res, 403, 'Acesso recusado.', 'unauthorized');
    if (['GET', 'HEAD'].includes(req.method)) return serve(req, res, target);
    if (['POST', 'PUT'].includes(req.method)) {
      const exists = await stat(target.file).then(() => true, () => false);
      if (exists && req.method === 'POST' && req.headers['x-upsert'] !== 'true') return fail(res, 409, 'The resource already exists', 'Duplicate');
      await store(req, target, req.headers['content-type']);
      return send(res, 200, { Key: `${m[1]}/${target.name}`, Id: randomUUID(), path: target.name });
    }
  }
  return fail(res, 404, 'Recurso indisponível.', 'not_found');
}
const HOP = ['host', 'connection', 'content-length', 'transfer-encoding', 'keep-alive', 'upgrade', 'expect', 'proxy-connection', 'te', 'trailer', 'accept-encoding'];
async function rawBody(req, limit = 64 * 1024 * 1024) {
  const chunks = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > limit) throw Object.assign(new Error('Pedido grande demais.'), { status: 413 }); chunks.push(c); }
  return Buffer.concat(chunks);
}
// Buffer the body so a request can be retried while PostgREST (re)starts, and strip hop-by-hop
// headers that undici's fetch rejects (a rejected header previously surfaced as a fake 503).
async function rest(req, res, path, url) {
  const headers = {};
  for (const [k, v] of Object.entries(req.headers)) if (!HOP.includes(k) && v !== undefined) headers[k] = Array.isArray(v) ? v.join(', ') : v;
  if (!headers.authorization && headers.apikey) headers.authorization = `Bearer ${headers.apikey}`;
  const body = ['GET', 'HEAD'].includes(req.method) ? undefined : await rawBody(req);
  let upstream, lastError;
  for (let i = 0; i < 20 && !upstream; i++) {
    try { upstream = await fetch(`http://127.0.0.1:${PORTS.postgrest}${path}${url.search}`, { method: req.method, headers, body }); }
    catch (e) {
      lastError = e;
      const code = e?.cause?.code || '';
      if (!['ECONNREFUSED', 'ECONNRESET', 'UND_ERR_SOCKET', 'EPIPE'].includes(code)) break;
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  if (!upstream) {
    const code = lastError?.cause?.code || '';
    console.error('rest', req.method, path, lastError?.message, code, lastError?.cause?.message || '');
    if (['ECONNREFUSED', 'ECONNRESET', 'UND_ERR_SOCKET', 'EPIPE'].includes(code)) throw Object.assign(new Error('O serviço local de dados (PostgREST) não está respondendo. Feche e abra o MotionMRO pelo ABRIR; se continuar, envie o arquivo logs\\postgrest.log.'), { status: 503, code: 'service_unavailable' });
    throw Object.assign(new Error(`Falha ao repassar o pedido ao banco local: ${lastError?.message || 'erro desconhecido'}`), { status: 502, code: 'gateway_forward_failed' });
  }
  const out = Object.fromEntries(upstream.headers);
  delete out['content-encoding']; delete out['content-length']; delete out['transfer-encoding']; delete out.connection;
  const data = Buffer.from(await upstream.arrayBuffer());
  if (upstream.status >= 500) console.error('rest upstream', upstream.status, req.method, path, data.toString().slice(0, 500));
  res.writeHead(upstream.status, { ...out, ...cors, 'content-length': data.length });
  res.end(req.method === 'HEAD' ? undefined : data);
}
export const server = http.createServer(async (req, res) => {
  try {
    if (!['127.0.0.1', 'localhost'].includes(String(req.headers.host || '').split(':')[0])) return fail(res, 403, 'Origem inválida.');
    if (req.headers.origin && !ORIGINS.has(req.headers.origin)) return fail(res, 403, 'Origem inválida.');
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
    const url = new URL(req.url, 'http://127.0.0.1');
    const m = /^\/(auth|rest|storage)\/v1(\/.*)?$/.exec(url.pathname);
    if (!m) return fail(res, 404, 'Recurso indisponível.', 'not_found');
    const path = m[2] || '/';
    if (m[1] === 'auth') return await auth(req, res, path, url);
    if (m[1] === 'storage') return await storage(req, res, path, url);
    return await rest(req, res, path, url);
  } catch (e) {
    if (res.headersSent) return res.destroy();
    if (e?.status) return fail(res, e.status, e.message, e.code || 'request_failed');
    console.error('gateway', e?.message || e);
    fail(res, 500, 'Falha no serviço local.', 'unexpected_failure');
  }
});
server.requestTimeout = 0;
server.listen(PORTS.gateway, '127.0.0.1', () => console.log(`Serviço local de dados em http://127.0.0.1:${PORTS.gateway}`));
