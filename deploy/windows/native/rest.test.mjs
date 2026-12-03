// Integration test for the built-in REST API. Needs a PostgreSQL with bootstrap.sql and
// deploy/local/migrations applied; set REST_TEST_PG=host:port (user postgres, trust auth).
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import postgres from 'postgres';
import { createClient } from '@supabase/supabase-js';
import { createRest, parseSelect } from './rest.mjs';

test('select parser understands aliases, casts and embeds', () => {
  assert.deepEqual(parseSelect('id,n:name,age::text,p:profiles!user_id(name,email)').map((i) => i.alias), ['id', 'n', 'age', 'p']);
  assert.equal(parseSelect('*,trial_claims(id)')[1].embed, 'trial_claims');
});

const target = process.env.REST_TEST_PG;
test('REST API serves the client SDK like PostgREST', { skip: !target && 'REST_TEST_PG not set' }, async () => {
  const [host, port] = target.split(':');
  const sql = postgres({ host, port: Number(port), user: 'postgres', database: 'postgres', ssl: false, max: 3, onnotice: () => {} });
  const handle = createRest(sql, { log: () => {} });
  const tokens = {};
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const chunks = []; for await (const c of req) chunks.push(c);
    const text = Buffer.concat(chunks).toString();
    const claims = tokens[(req.headers.authorization || '').replace('Bearer ', '')] ?? null;
    const r = await handle({ method: req.method, path: url.pathname.replace('/rest/v1', ''), params: [...url.searchParams], body: text ? JSON.parse(text) : undefined, prefer: req.headers.prefer, accept: req.headers.accept }, claims);
    res.writeHead(r.status, r.headers); res.end(r.body);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const [a, b] = [crypto.randomUUID(), crypto.randomUUID()];
    for (const [id, email] of [[a, `a${a}@t.io`], [b, `b${b}@t.io`]]) await sql`INSERT INTO auth.users (id, email) VALUES (${id}, ${email})`;
    tokens.svc = { role: 'service_role' }; tokens.a = { role: 'authenticated', sub: a }; tokens.b = { role: 'authenticated', sub: b };
    const opts = (t) => ({ auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${t}` } } });
    const svc = createClient(base, 'svc', opts('svc')), ua = createClient(base, 'a', opts('a')), ub = createClient(base, 'b', opts('b'));

    // Signup trigger rows exist and RLS isolates owners.
    const own = await ua.from('profiles').select('*').eq('id', a).single();
    assert.equal(own.error, null); assert.equal(own.data.id, a);
    const other = await ua.from('profiles').select('id').eq('id', b).maybeSingle();
    assert.equal(other.error, null); assert.equal(other.data, null);
    const missing = await ua.from('profiles').select('id').eq('id', b).single();
    assert.equal(missing.error.code, 'PGRST116');

    // Insert with representation, update, filters, order, range and count.
    const ins = await ua.from('customer_projects').insert({ id: crypto.randomUUID(), user_id: a, kind: 'overlay', name: 'Um', data: { x: [1, 2] } }).select('id,name,data').single();
    assert.equal(ins.error, null, JSON.stringify(ins.error)); assert.deepEqual(ins.data.data, { x: [1, 2] });
    await ua.from('customer_projects').insert([{ id: crypto.randomUUID(), user_id: a, kind: 'motion', name: 'Dois', data: {} }]);
    const upd = await ua.from('customer_projects').update({ name: 'Um+' }).eq('id', ins.data.id).select('name');
    assert.deepEqual(upd.data, [{ name: 'Um+' }]);
    const list = await ua.from('customer_projects').select('id,name', { count: 'exact' }).in('kind', ['motion', 'overlay']).order('name', { ascending: false }).range(0, 0);
    assert.equal(list.count, 2); assert.equal(list.data.length, 1); assert.equal(list.data[0].name, 'Um+');
    const orq = await ua.from('customer_projects').select('name').or('name.eq.Dois,name.ilike.zz*');
    assert.deepEqual(orq.data, [{ name: 'Dois' }]);
    const blocked = await ub.from('customer_projects').update({ name: 'hack' }).eq('id', ins.data.id).select('id');
    assert.deepEqual(blocked.data, []);
    const intruder = await ub.from('customer_projects').insert({ id: crypto.randomUUID(), user_id: a, kind: 'overlay', name: 'x', data: {} });
    assert.ok(intruder.error, 'RLS must refuse writing for another owner');

    // Project saves are repeated user upserts: the second save must replace the stored JSON.
    const pid = crypto.randomUUID();
    const s1 = await ua.from('customer_projects').upsert({ id: pid, kind: 'overlay', name: 'P', data: { overlays: [] }, user_id: a, updated_at: new Date().toISOString() });
    assert.equal(s1.error, null);
    const s2 = await ua.from('customer_projects').upsert({ id: pid, kind: 'overlay', name: 'P', data: { overlays: [{ id: 'o1' }], status: 'pronto' }, user_id: a, updated_at: new Date().toISOString() });
    assert.equal(s2.error, null);
    const saved = await ua.from('customer_projects').select('data').eq('id', pid).eq('kind', 'overlay').eq('user_id', a).maybeSingle();
    assert.equal(saved.data.data.overlays.length, 1);
    // Embeds through foreign keys, upsert, RPC and delete.
    const emb = await svc.from('customer_projects').select('id,profiles(id)').eq('user_id', a).limit(1).single();
    assert.equal(emb.error, null, JSON.stringify(emb.error)); assert.equal(emb.data.profiles.id, a);
    const up1 = await svc.from('desktop_licenses').upsert({ user_id: a }, { onConflict: 'user_id', ignoreDuplicates: true });
    assert.equal(up1.error, null, JSON.stringify(up1.error));
    const up2 = await svc.from('desktop_licenses').upsert({ user_id: a }, { onConflict: 'user_id', ignoreDuplicates: true });
    assert.equal(up2.error, null);
    const many = await svc.from('profiles').select('id,desktop_licenses(*)').eq('id', a).single();
    assert.equal(many.error, null, JSON.stringify(many.error));
    const role = await ua.rpc('has_role', { _user_id: a, _role: 'admin' });
    assert.equal(role.error, null, JSON.stringify(role.error)); assert.equal(role.data, false);
    const del = await ua.from('customer_projects').delete().eq('id', ins.data.id);
    assert.equal(del.error, null); assert.equal(del.status, 204);
    const after = await ua.from('customer_projects').select('id', { count: 'exact', head: true });
    assert.equal(after.count, 2);
    const bad = await ua.from('customer_projects').select('nope');
    assert.equal(bad.error.code, '42703');
  } finally { server.close(); await sql.end(); }
});
