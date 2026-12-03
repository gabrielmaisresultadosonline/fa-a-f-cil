// Built-in PostgREST-compatible REST API for the native Windows backend.
// Replaces postgrest.exe (unsigned, blocked by Smart App Control on some PCs) with code running in
// the signed node.exe. Implements the subset the client SDK uses: select with embeds, filters,
// order/limit/offset, insert/upsert/update/delete, single-object responses, exact counts and RPC.
// Every request runs in its own transaction as the caller's role with JWT claims set, so RLS
// policies and auth.uid() behave exactly as with PostgREST.

const ROLES = new Set(['anon', 'authenticated', 'service_role']);
const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;
const TYPE = /^[A-Za-z_][A-Za-z0-9_ ]*(\[\])?$/;
const RESERVED = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns', 'or', 'and', 'not.or', 'not.and']);
const q = (name) => `"${String(name).replace(/"/g, '""')}"`;

export class RestError extends Error {
  constructor(status, code, message, details = null, hint = null) { super(message); Object.assign(this, { status, code, details, hint }); }
}

export async function loadSchema(sql) {
  const [cols, uniques, fks, fns] = await Promise.all([
    sql.unsafe(`SELECT c.relname AS t, a.attname AS c, format_type(a.atttypid, a.atttypmod) AS ty
      FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind IN ('r','v','m','p','f') AND a.attnum > 0 AND NOT a.attisdropped ORDER BY a.attnum`),
    sql.unsafe(`SELECT c.relname AS t, i.indisprimary AS pk, array(SELECT a.attname FROM unnest(i.indkey) k JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = k ORDER BY a.attname)::text[] AS cols
      FROM pg_index i JOIN pg_class c ON c.oid = i.indrelid JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND i.indisunique AND i.indpred IS NULL`),
    sql.unsafe(`SELECT con.conname AS name, c1.relname AS src, c2.relname AS dst,
        array(SELECT a.attname FROM unnest(con.conkey) WITH ORDINALITY k(n, o) JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = k.n ORDER BY k.o)::text[] AS scols,
        array(SELECT a.attname FROM unnest(con.confkey) WITH ORDINALITY k(n, o) JOIN pg_attribute a ON a.attrelid = con.confrelid AND a.attnum = k.n ORDER BY k.o)::text[] AS dcols
      FROM pg_constraint con JOIN pg_class c1 ON c1.oid = con.conrelid JOIN pg_class c2 ON c2.oid = con.confrelid
      JOIN pg_namespace n1 ON n1.oid = c1.relnamespace JOIN pg_namespace n2 ON n2.oid = c2.relnamespace
      WHERE con.contype = 'f' AND n1.nspname = 'public' AND n2.nspname = 'public'`),
    sql.unsafe(`SELECT p.proname AS name, p.proretset AS setof, p.prorettype = 'void'::regtype AS void, p.pronargdefaults AS ndef,
        coalesce(p.proargnames, '{}')::text[] AS names, coalesce(p.proargmodes::text[], '{}') AS modes,
        array(SELECT format_type(t, NULL) FROM unnest(p.proargtypes) t)::text[] AS types
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.prokind = 'f'`),
  ]);
  const tables = new Map();
  for (const r of cols) { if (!tables.has(r.t)) tables.set(r.t, { cols: new Map(), pk: [], uniques: [] }); tables.get(r.t).cols.set(r.c, r.ty); }
  for (const u of uniques) { const t = tables.get(u.t); if (!t) continue; t.uniques.push(u.cols); if (u.pk) t.pk = u.cols; }
  const functions = new Map();
  for (const f of fns) {
    // Only IN/INOUT/VARIADIC arguments are passed by name.
    const ins = []; let ti = 0;
    f.names.forEach((n, i) => { const m = f.modes[i] || 'i'; if (m === 'i' || m === 'b' || m === 'v') { ins.push({ name: n, type: f.types[ti] }); } if (m === 'i' || m === 'b' || m === 'v') ti++; });
    if (!f.names.length) f.types.forEach((ty) => ins.push({ name: '', type: ty }));
    if (!functions.has(f.name)) functions.set(f.name, []);
    functions.get(f.name).push({ args: ins, required: ins.length - f.ndef, setof: f.setof, void: f.void });
  }
  return { tables, fks, functions };
}

// ---------- parsing ----------
function splitTop(text, sep = ',') {
  const out = []; let depth = 0, cur = '', quote = false;
  for (const ch of text) {
    if (ch === '"') quote = !quote;
    if (!quote && ch === '(') depth++;
    if (!quote && ch === ')') depth--;
    if (!quote && depth === 0 && ch === sep) { out.push(cur); cur = ''; continue; }
    cur += ch;
  }
  if (cur.length) out.push(cur);
  return out.map((s) => s.trim()).filter(Boolean);
}
export function parseSelect(text) {
  const items = [];
  for (const raw of splitTop(text || '*')) {
    const open = raw.indexOf('(');
    if (open > 0 && raw.endsWith(')')) {
      let head = raw.slice(0, open), alias = null, hint = null, inner = false;
      if (head.includes(':')) [alias, head] = head.split(':');
      const bang = head.split('!'); head = bang[0];
      for (const b of bang.slice(1)) { if (b === 'inner') inner = true; else if (b !== 'left') hint = b; }
      items.push({ embed: head.trim(), alias: alias?.trim() || head.trim(), hint, inner, children: parseSelect(raw.slice(open + 1, -1) || '*') });
      continue;
    }
    if (raw === '*') { items.push({ star: true }); continue; }
    let col = raw, alias = null, cast = null;
    if (col.includes(':') && !col.includes('::')) [alias, col] = col.split(':');
    else if (/^[^:]+:[^:]/.test(col) && col.includes('::')) { const i = col.indexOf(':'); alias = col.slice(0, i); col = col.slice(i + 1); }
    if (col.includes('::')) [col, cast] = col.split('::');
    items.push({ col: col.trim(), alias: (alias || col).trim(), cast: cast?.trim() || null });
  }
  return items;
}
function parseList(v) {
  if (!v.startsWith('(') || !v.endsWith(')')) throw new RestError(400, 'PGRST100', `Lista inválida: ${v}`);
  return splitTop(v.slice(1, -1)).map((x) => (x.startsWith('"') && x.endsWith('"') ? x.slice(1, -1).replace(/\\"/g, '"') : x));
}

class Builder {
  constructor() { this.params = []; this.n = 0; }
  p(value) { this.params.push(value); return `$${this.params.length}`; }
  alias() { return `_t${this.n++}`; }
}

function columnType(table, col, name) {
  const ty = table.cols.get(col);
  if (!ty) throw new RestError(400, '42703', `column ${name}.${col} does not exist`);
  return ty;
}
function condition(b, table, tname, alias, col, opExpr) {
  if (!IDENT.test(col)) throw new RestError(400, 'PGRST100', `Filtro inválido: ${col}`);
  const ty = columnType(table, col, tname);
  let negate = false, rest = opExpr;
  if (rest.startsWith('not.')) { negate = true; rest = rest.slice(4); }
  const dot = rest.indexOf('.');
  if (dot < 0) throw new RestError(400, 'PGRST100', `Filtro inválido: ${col}=${opExpr}`);
  const op = rest.slice(0, dot), val = rest.slice(dot + 1), c = `${alias}.${q(col)}`;
  const typed = (v) => `${b.p(v)}::text::${ty}`;
  const ops = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=' };
  let expr;
  if (ops[op]) expr = `${c} ${ops[op]} ${typed(val)}`;
  else if (op === 'like' || op === 'ilike') expr = `${c}::text ${op === 'like' ? 'LIKE' : 'ILIKE'} ${b.p(val.replace(/\*/g, '%'))}`;
  else if (op === 'is') {
    const lit = { null: 'NULL', true: 'TRUE', false: 'FALSE', unknown: 'UNKNOWN', not_null: 'NOT NULL' }[val.toLowerCase()];
    if (!lit) throw new RestError(400, 'PGRST100', `Valor inválido para is: ${val}`);
    expr = `${c} IS ${lit}`;
  } else if (op === 'in') { const list = parseList(val); expr = list.length ? `${c} IN (${list.map(typed).join(', ')})` : 'FALSE'; }
  else if (op === 'cs') expr = `${c} @> ${typed(val)}`;
  else if (op === 'cd') expr = `${c} <@ ${typed(val)}`;
  else if (op === 'ov') expr = `${c} && ${typed(val.startsWith('(') ? `{${parseList(val).join(',')}}` : val)}`;
  else throw new RestError(400, 'PGRST100', `Operador não suportado: ${op}`);
  return negate ? `NOT (${expr})` : expr;
}
function logicTree(b, table, tname, alias, kind, text) {
  // text: "(a.eq.1,b.gt.2,and(c.is.null,d.eq.x))"
  const parts = parseListRaw(text).map((part) => {
    let neg = false, s = part;
    if (s.startsWith('not.and(') || s.startsWith('not.or(')) { neg = true; s = s.slice(4); }
    const m = /^(and|or)(\(.*\))$/.exec(s);
    if (m) { const e = logicTree(b, table, tname, alias, m[1], m[2]); return neg ? `NOT ${e}` : e; }
    const d = s.indexOf('.');
    return condition(b, table, tname, alias, s.slice(0, d), s.slice(d + 1));
  });
  return `(${parts.join(kind === 'or' ? ' OR ' : ' AND ')})`;
}
function parseListRaw(v) {
  if (!v.startsWith('(') || !v.endsWith(')')) throw new RestError(400, 'PGRST100', `Expressão inválida: ${v}`);
  return splitTop(v.slice(1, -1));
}
function whereClause(b, table, tname, alias, params) {
  const conds = [];
  for (const [key, value] of params) {
    if (key === 'or' || key === 'and') { conds.push(logicTree(b, table, tname, alias, key, value)); continue; }
    if (key === 'not.or' || key === 'not.and') { conds.push(`NOT ${logicTree(b, table, tname, alias, key.slice(4), value)}`); continue; }
    if (RESERVED.has(key)) continue;
    if (key.includes('.')) throw new RestError(400, 'PGRST100', `Filtro em recurso incorporado não suportado: ${key}`);
    conds.push(condition(b, table, tname, alias, key, value));
  }
  return conds;
}
function orderClause(table, tname, alias, text) {
  if (!text) return '';
  return ' ORDER BY ' + splitTop(text).map((part) => {
    const [col, ...mods] = part.split('.');
    columnType(table, col, tname);
    let s = `${alias}.${q(col)}`;
    if (mods.includes('desc')) s += ' DESC'; else if (mods.includes('asc')) s += ' ASC';
    if (mods.includes('nullsfirst')) s += ' NULLS FIRST'; if (mods.includes('nullslast')) s += ' NULLS LAST';
    return s;
  }).join(', ');
}

function relation(schema, base, target, hint) {
  const out = [];
  for (const fk of schema.fks) {
    if (fk.src === base && fk.dst === target) out.push({ fk, many: false, local: fk.scols, remote: fk.dcols });
    if (fk.dst === base && fk.src === target) {
      const t = schema.tables.get(target);
      const unique = t.uniques.some((u) => u.length === fk.scols.length && [...fk.scols].sort().every((c, i) => c === u[i]));
      out.push({ fk, many: !unique, local: fk.dcols, remote: fk.scols });
    }
  }
  const pick = hint ? out.filter((r) => r.fk.name === hint || r.local.includes(hint) || r.remote.includes(hint)) : out;
  if (!pick.length) throw new RestError(400, 'PGRST200', `Could not find a relationship between '${base}' and '${target}' in the schema cache`);
  return pick[0];
}
function columnsSql(b, schema, tname, alias, items) {
  const table = schema.tables.get(tname);
  const parts = [], joins = [];
  for (const it of items) {
    if (it.star) { parts.push(`${alias}.*`); continue; }
    if (it.embed) {
      const target = schema.tables.get(it.embed);
      if (!target) throw new RestError(400, 'PGRST200', `Could not find a relationship between '${tname}' and '${it.embed}' in the schema cache`);
      const rel = relation(schema, tname, it.embed, it.hint);
      const a = b.alias();
      const on = rel.local.map((c, i) => `${a}.${q(rel.remote[i])} = ${alias}.${q(c)}`).join(' AND ');
      const inner = `SELECT ${columnsSql(b, schema, it.embed, a, it.children)} FROM public.${q(it.embed)} ${a} WHERE ${on}`;
      parts.push(rel.many ? `coalesce((SELECT json_agg(_e) FROM (${inner}) _e), '[]'::json) AS ${q(it.alias)}` : `(SELECT row_to_json(_e) FROM (${inner} LIMIT 1) _e) AS ${q(it.alias)}`);
      if (it.inner) joins.push(`EXISTS (SELECT 1 FROM public.${q(it.embed)} ${a}x WHERE ${rel.local.map((c, i) => `${a}x.${q(rel.remote[i])} = ${alias}.${q(c)}`).join(' AND ')})`);
      continue;
    }
    columnType(table, it.col, tname);
    if (it.cast && !TYPE.test(it.cast)) throw new RestError(400, 'PGRST100', `Conversão inválida: ${it.cast}`);
    parts.push(`${alias}.${q(it.col)}${it.cast ? `::${it.cast}` : ''} AS ${q(it.alias)}`);
  }
  columnsSql.lastJoins = joins;
  return parts.join(', ') || `${alias}.*`;
}

function preferences(header) {
  const p = {};
  for (const part of String(header || '').split(',')) { const [k, v] = part.trim().split('='); if (k) p[k] = v ?? true; }
  return p;
}

// Build the statement for one request. Exported for tests.
export function plan(schema, { method, path, params, body, prefer }) {
  const b = new Builder();
  const rpc = /^\/rpc\/([^/]+)$/.exec(path);
  if (rpc) {
    const name = decodeURIComponent(rpc[1]);
    const overloads = schema.functions.get(name);
    if (!overloads) throw new RestError(404, 'PGRST202', `Could not find the function public.${name} in the schema cache`);
    const args = method === 'GET' ? Object.fromEntries(params) : (body && typeof body === 'object' && !Array.isArray(body) ? body : {});
    const keys = Object.keys(args);
    const fn = overloads.find((f) => keys.every((k) => f.args.some((a) => a.name === k)) && f.args.slice(0, f.required).every((a) => keys.includes(a.name)));
    if (!fn) throw new RestError(404, 'PGRST202', `Could not find the function public.${name}(${keys.join(', ')}) in the schema cache`);
    const call = `public.${q(name)}(${keys.map((k) => { const a = fn.args.find((x) => x.name === k); const v = args[k]; return `${q(k)} => ${b.p(v === null || v === undefined ? null : typeof v === 'object' ? JSON.stringify(v) : String(v))}::text::${a.type}`; }).join(', ')})`;
    const text = fn.void ? `SELECT ${call}, NULL::json AS body` : fn.setof ? `SELECT coalesce(json_agg(_r), '[]'::json) AS body FROM ${call} _r` : `SELECT to_json(${call}) AS body`;
    return { text, params: b.params, kind: fn.void ? 'void' : fn.setof ? 'rows' : 'scalar' };
  }
  const m = /^\/([^/]+)$/.exec(path);
  if (!m) throw new RestError(404, 'PGRST125', 'Invalid path specified in request URL');
  const tname = decodeURIComponent(m[1]);
  const table = schema.tables.get(tname);
  if (!table) throw new RestError(404, '42P01', `relation "public.${tname}" does not exist`);
  const get = (k) => { const e = params.find(([key]) => key === k); return e ? e[1] : null; };
  const select = parseSelect(get('select') || '*');
  const a = b.alias();
  const filters = whereClause(b, table, tname, a, params);
  const count = prefer.count === 'exact';

  if (method === 'GET' || method === 'HEAD') {
    const cols = columnsSql(b, schema, tname, a, select);
    const where = [...filters, ...columnsSql.lastJoins];
    const w = where.length ? ` WHERE ${where.join(' AND ')}` : '';
    const limit = get('limit'), offset = get('offset');
    const lim = limit !== null ? ` LIMIT ${Math.max(0, parseInt(limit, 10) || 0)}` : '';
    const off = offset !== null ? ` OFFSET ${Math.max(0, parseInt(offset, 10) || 0)}` : '';
    const inner = `SELECT ${cols} FROM public.${q(tname)} ${a}${w}${orderClause(table, tname, a, get('order'))}${lim}${off}`;
    const countSql = count ? `, (SELECT count(*) FROM public.${q(tname)} ${a}${w})::bigint AS total` : '';
    return { text: `SELECT coalesce(json_agg(_r), '[]'::json) AS body${countSql} FROM (${inner}) _r`, params: b.params, kind: 'rows', offset: parseInt(offset || '0', 10) || 0 };
  }

  const returning = prefer.return === 'representation';
  const finish = (cte, ret = '*') => {
    const r = b.alias();
    const cols = returning ? columnsSql(b, schema, tname, r, select) : '1';
    return `WITH _w AS (${cte} RETURNING ${ret}) SELECT ${returning ? `coalesce((SELECT json_agg(_r) FROM (SELECT ${cols} FROM _w ${r}) _r), '[]'::json)` : `'[]'::json`} AS body, (SELECT count(*) FROM _w)::bigint AS total`;
  };
  if (method === 'POST') {
    const rows = Array.isArray(body) ? body : [body ?? {}];
    const listed = get('columns');
    const keys = listed ? splitTop(listed).map((s) => s.replace(/"/g, '')) : [...new Set(rows.flatMap((r) => Object.keys(r || {})))];
    keys.forEach((k) => columnType(table, k, tname));
    let cte;
    if (!keys.length) cte = `INSERT INTO public.${q(tname)} DEFAULT VALUES`;
    else cte = `INSERT INTO public.${q(tname)} (${keys.map(q).join(', ')}) SELECT ${keys.map(q).join(', ')} FROM json_populate_recordset(NULL::public.${q(tname)}, ${b.p(JSON.stringify(rows))}::text::json)`;
    const resolution = prefer.resolution;
    if (resolution === 'merge-duplicates' || resolution === 'ignore-duplicates') {
      const target = get('on_conflict') ? splitTop(get('on_conflict')) : table.pk;
      target.forEach((k) => columnType(table, k, tname));
      if (!target.length) throw new RestError(400, 'PGRST100', 'Tabela sem chave para upsert.');
      const updates = keys.filter((k) => !target.includes(k));
      cte += ` ON CONFLICT (${target.map(q).join(', ')}) ` + (resolution === 'ignore-duplicates' || !updates.length ? 'DO NOTHING' : `DO UPDATE SET ${updates.map((k) => `${q(k)} = EXCLUDED.${q(k)}`).join(', ')}`);
    }
    return { text: finish(cte), params: b.params, kind: 'write', created: true };
  }
  if (method === 'PATCH') {
    const keys = Object.keys(body || {});
    keys.forEach((k) => columnType(table, k, tname));
    if (!keys.length) return { text: `SELECT '[]'::json AS body, 0::bigint AS total`, params: [], kind: 'write' };
    const w = filters.length ? ` WHERE ${filters.join(' AND ')}` : '';
    const src = `json_populate_record(NULL::public.${q(tname)}, ${b.p(JSON.stringify(body))}::text::json)`;
    const cte = `UPDATE public.${q(tname)} ${a} SET ${keys.map((k) => `${q(k)} = _src.${q(k)}`).join(', ')} FROM ${src} _src${w}`;
    return { text: finish(cte, `${a}.*`), params: b.params, kind: 'write', patch: true };
  }
  if (method === 'DELETE') {
    const w = filters.length ? ` WHERE ${filters.join(' AND ')}` : '';
    return { text: finish(`DELETE FROM public.${q(tname)} ${a}${w}`), params: b.params, kind: 'write' };
  }
  throw new RestError(405, 'PGRST117', `Unsupported HTTP method: ${method}`);
}

function pgStatus(e, role) {
  const c = String(e.code || '');
  if (c === '42501') return role === 'anon' ? 401 : 403;
  if (c === '23505' || c === '23503') return 409;
  if (c === '42883' || c === '42P01') return 404;
  if (c === '57014') return 504;
  if (/^(08|53|57P)/.test(c) || ['ECONNREFUSED', 'ECONNRESET', 'CONNECTION_CLOSED', 'CONNECT_TIMEOUT', 'CONNECTION_ENDED'].includes(c)) return 503;
  if (/^(22|23|2B|42|P0|PT|0L|0P|28|40)/.test(c)) return 400;
  return 500;
}

/**
 * Creates the REST handler. `claims` is the verified JWT payload or null (anon).
 * Returns { status, headers, body } where body is a string or empty.
 */
export function createRest(sql, { log = console.error } = {}) {
  let schema = null, loadedAt = 0, loading = null;
  const getSchema = async (fresh = false) => {
    if (!fresh && schema && Date.now() - loadedAt < 60000) return schema;
    loading ??= loadSchema(sql).then((s) => { schema = s; loadedAt = Date.now(); return s; }).finally(() => { loading = null; });
    return loading;
  };
  async function run(req, claims) {
    const role = claims?.role || 'anon';
    if (!ROLES.has(role)) throw new RestError(401, 'PGRST301', 'Função de acesso inválida.');
    const prefer = preferences(req.prefer);
    let p;
    try { p = plan(await getSchema(), { ...req, prefer }); }
    catch (e) { if (e instanceof RestError && ['42703', '42P01', 'PGRST200', 'PGRST202'].includes(e.code)) p = plan(await getSchema(true), { ...req, prefer }); else throw e; }
    const rows = await sql.begin(async (tx) => {
      await tx.unsafe(`SELECT set_config('role', $1, true), set_config('request.jwt.claims', $2, true), set_config('request.jwt.claim.sub', $3, true), set_config('request.jwt.claim.role', $1, true), set_config('request.method', $4, true), set_config('search_path', 'public, extensions', true)`,
        [role, JSON.stringify(claims || { role: 'anon' }), String(claims?.sub || ''), req.method]);
      return tx.unsafe(p.text, p.params);
    });
    const row = rows[0] || {};
    let data = row.body, total = row.total == null ? null : Number(row.total);
    const single = /application\/vnd\.pgrst\.object\+json/.test(req.accept || '');
    const headers = { 'Content-Type': 'application/json; charset=utf-8' };
    if (p.kind === 'void') return { status: 204, headers, body: '' };
    if (p.kind === 'scalar') return { status: 200, headers, body: JSON.stringify(data ?? null) };
    data = Array.isArray(data) ? data : [];
    if (p.kind === 'rows') {
      const n = data.length, start = p.offset || 0;
      headers['Content-Range'] = `${n ? `${start}-${start + n - 1}` : '*'}/${prefer.count === 'exact' && total !== null ? total : '*'}`;
    } else headers['Content-Range'] = `*/${total ?? '*'}`;
    if (single && (p.kind === 'rows' || prefer.return === 'representation')) {
      if (data.length !== 1) throw new RestError(406, 'PGRST116', 'JSON object requested, multiple (or no) rows returned', `The result contains ${data.length} rows`);
      return { status: p.created ? 201 : 200, headers, body: JSON.stringify(data[0]) };
    }
    if (p.kind === 'write' && prefer.return !== 'representation') return { status: p.created ? 201 : 204, headers, body: '' };
    return { status: p.created ? 201 : 200, headers, body: JSON.stringify(data) };
  }
  return async function handle(req, claims) {
    try { return await run(req, claims); }
    catch (e) {
      const status = e instanceof RestError ? e.status : pgStatus(e, claims?.role || 'anon');
      if (status >= 500) log('rest', req.method, req.path, e?.code || '', e?.message || e);
      const body = e instanceof RestError ? { code: e.code, message: e.message, details: e.details, hint: e.hint }
        : status === 503 ? { code: 'PGRST001', message: 'O banco local não está respondendo. Feche e abra o MotionMRO pelo ABRIR; se continuar, envie o arquivo postgres.log.', details: null, hint: null }
        : status >= 500 ? { code: String(e?.code || 'PGRST000'), message: 'Falha no banco local.', details: null, hint: null }
        : { code: String(e?.code || ''), message: e?.message || 'Falha no pedido.', details: e?.detail ?? null, hint: e?.hint ?? null };
      return { status, headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify(body) };
    }
  };
}
