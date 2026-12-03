// Integration test for machine binding. Needs all deploy/local migrations and REST_TEST_PG=host:port.
import test from 'node:test';
import assert from 'node:assert/strict';
import postgres from 'postgres';

const target = process.env.REST_TEST_PG;
const sql = target ? postgres({ host: target.split(':')[0], port: Number(target.split(':')[1]), user: 'postgres', database: 'postgres', ssl: false, max: 5, onnotice: () => {} }) : null;
const user = crypto.randomUUID();
const otherUser = crypto.randomUUID();
const first = crypto.randomUUID();
const second = crypto.randomUUID();
const third = crypto.randomUUID();
const machineA = 'a'.repeat(64);
const machineB = 'b'.repeat(64);
const machineC = 'c'.repeat(64);
const keyA = '1'.repeat(64);
const keyB = '2'.repeat(64);
const bind = (id, fingerprint, secret, who = user, ip = '192.0.2.1') => sql`select public.bind_desktop_installation(${id}, ${who}, '20261203', ${secret}, ${fingerprint}, 'PC-TESTE', 'Windows 11', '10.0.22631', ${ip}, 'test') as id`;
const verify = (id, fingerprint, secret, who = user) => sql`select public.verify_desktop_installation(${id}, ${who}, ${secret}, ${fingerprint}) as ok`;

test('vínculo e limite de máquinas no PostgreSQL', { skip: !target && 'REST_TEST_PG not set' }, async (t) => {
  if (!sql) return;
  try {
    await sql`insert into auth.users (id,email) values (${user},${user+'@test.local'}),(${otherUser},${otherUser+'@test.local'})`;
    await sql`insert into public.desktop_licenses (user_id,plan_type,expires_at,max_installations) values (${user},'anual',now()+interval '1 year',1),(${otherUser},'anual',now()+interval '1 year',1)`;

    await t.test('primeira máquina guarda sistema e IP sem guardar o segredo original', async () => {
      const [row] = await bind(first, machineA, keyA);
      assert.equal(row.id, first);
      const [saved] = await sql`select machine_name,os_name,last_ip,secret_hash from public.desktop_installations where id=${first}`;
      assert.deepEqual([saved.machine_name, saved.os_name, saved.last_ip, saved.secret_hash], ['PC-TESTE', 'Windows 11', '192.0.2.1', keyA]);
      assert.notEqual(saved.secret_hash, 'raw-local-secret');
    });

    await t.test('mesma máquina com outro IP continua autorizada', async () => {
      await bind(first, machineA, keyA, user, '198.51.100.8');
      const [result] = await verify(first, machineA, keyA);
      assert.equal(result.ok, true);
      const [saved] = await sql`select first_ip,last_ip from public.desktop_installations where id=${first}`;
      assert.deepEqual([saved.first_ip, saved.last_ip], ['192.0.2.1', '198.51.100.8']);
    });

    await t.test('cópia da mesma instalação em outra máquina é recusada', async () => {
      await assert.rejects(bind(first, machineB, keyA), /installation_machine/);
      await assert.rejects(verify(first, machineB, keyA), /installation_machine/);
    });

    await t.test('segunda máquina é recusada no limite 1 e aceita quando o Admin permite 3', async () => {
      await assert.rejects(bind(second, machineB, keyB), /installation_limit:1/);
      await sql`update public.desktop_licenses set max_installations=3 where user_id=${user}`;
      await bind(second, machineB, keyB);
      await bind(third, machineC, '3'.repeat(64));
      await assert.rejects(bind(crypto.randomUUID(), 'd'.repeat(64), '4'.repeat(64)), /installation_limit:3/);
    });

    await t.test('reinstalação na mesma máquina reutiliza o vínculo e não consome outra vaga', async () => {
      const replacement = crypto.randomUUID();
      const [row] = await bind(replacement, machineA, '5'.repeat(64));
      assert.equal(row.id, first);
      const [count] = await sql`select count(*)::int as total from public.desktop_installations where user_id=${user} and revoked_at is null`;
      assert.equal(count.total, 3);
    });

    await t.test('reset bloqueia a máquina, preserva envios e permite vincular de novo', async () => {
      const project = crypto.randomUUID();
      await sql`insert into public.desktop_generations (user_id,installation_id,project_id,name,kind,width,height,duration) values (${user},${second},${project},'Teste','overlay',1080,1920,10)`;
      await sql`update public.desktop_installations set revoked_at=now(),secret_hash=null,machine_fingerprint=null,bound_at=null where id=${second}`;
      await assert.rejects(verify(second, machineB, keyB), /installation_revoked/);
      const [generation] = await sql`select count(*)::int as total from public.desktop_generations where installation_id=${second}`;
      assert.equal(generation.total, 1);
      await bind(second, machineB, keyB, user, '203.0.113.4');
      const [result] = await verify(second, machineB, keyB);
      assert.equal(result.ok, true);
    });

    await t.test('outro cliente não pode assumir o vínculo e usuários comuns não executam as funções', async () => {
      await assert.rejects(bind(first, machineA, keyA, otherUser), /installation_owner/);
      await sql`set role authenticated`;
      try { await assert.rejects(sql`select public.bind_desktop_installation(${crypto.randomUUID()},${user},'1','a','b','c','d','e','f','g')`, /permission denied/); }
      finally { await sql`reset role`; }
    });

    await t.test('duas máquinas simultâneas não ultrapassam o limite 1', async () => {
      await sql`update public.desktop_licenses set max_installations=1 where user_id=${otherUser}`;
      const attempts = await Promise.allSettled([bind(crypto.randomUUID(), 'e'.repeat(64), '6'.repeat(64), otherUser), bind(crypto.randomUUID(), 'f'.repeat(64), '7'.repeat(64), otherUser)]);
      assert.equal(attempts.filter(item => item.status === 'fulfilled').length, 1);
      assert.equal(attempts.filter(item => item.status === 'rejected').length, 1);
      const [count] = await sql`select count(*)::int as total from public.desktop_installations where user_id=${otherUser} and revoked_at is null`;
      assert.equal(count.total, 1);
    });
  } finally {
    await sql`delete from auth.users where id in (${user},${otherUser})`;
    await sql.end();
  }
});
