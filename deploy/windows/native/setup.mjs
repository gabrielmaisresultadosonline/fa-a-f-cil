// Native Windows setup: `init` prepares PostgreSQL + migrations, `build` builds the app.
// Keeps existing data and secrets; safe to run again on every install or update.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { ensureNative, nativeStatus, pgBin, pgData, state, root, PORTS, cleanEnv } from './common.mjs';
import { localEnvironment } from '../../local-env.mjs';
import { readFileSync } from 'node:fs';

function run(binary, args, options = {}) {
  const r = spawnSync(binary, args, { cwd: root, encoding: 'utf8', windowsHide: true, ...options, env: { ...cleanEnv(options.env), ...(options.password ? { PGPASSWORD: options.password } : {}) } });
  if (r.error || r.status !== 0) {
    const detail = String(r.stderr || r.stdout || r.error?.message || '').split('\n').filter(Boolean).slice(-4).join('\n');
    throw new Error(`Falha ao executar ${binary.split(/[\\/]/).pop()}.\n${detail}`);
  }
  return r.stdout;
}
const ready = () => spawnSync(pgBin('pg_isready'), ['-h', '127.0.0.1', '-p', String(PORTS.postgres), '-U', 'postgres', '-q'], { windowsHide: true, env: cleanEnv() }).status === 0;
export function startPostgres() {
  if (ready()) return;
  run(pgBin('pg_ctl'), ['start', '-w', '-t', '120', '-D', pgData, '-l', join(state, 'postgres.log'), '-o', `-p ${PORTS.postgres} -h 127.0.0.1 -c shared_buffers=32MB -c max_connections=30 -c work_mem=4MB -c maintenance_work_mem=32MB -c effective_cache_size=256MB${process.platform === 'win32' ? '' : ` -k ${state}`}`], { stdio: 'ignore' });
  if (!ready()) throw new Error('O banco local não iniciou. Consulte postgres.log na pasta MotionMRO.');
}
export function writePostgrestConfig(c) {
  const file = join(state, 'postgrest.conf');
  writeFileSync(file, [
    `db-uri = "postgres://authenticator:${c.authenticatorPassword}@127.0.0.1:${PORTS.postgres}/postgres"`,
    'db-schemas = "public"', 'db-anon-role = "anon"', 'db-extra-search-path = "public, extensions"',
    `jwt-secret = "${c.jwtSecret}"`, 'server-host = "127.0.0.1"', `server-port = ${PORTS.postgrest}`, 'db-pool = 4', 'db-pool-max-idletime = 60', '',
  ].join('\n'), { mode: 0o600 });
  return file;
}
function init() {
  const c = ensureNative();
  if (!existsSync(join(pgData, 'PG_VERSION'))) {
    console.log('Criando banco de dados local...');
    const pw = join(state, '.pw-init');
    writeFileSync(pw, c.superPassword, { mode: 0o600 });
    try { run(pgBin('initdb'), ['-D', pgData, '-U', 'postgres', '--auth=scram-sha-256', `--pwfile=${pw}`, '-E', 'UTF8', '--locale=C'], { stdio: 'ignore' }); }
    finally { writeFileSync(pw, ''); }
  }
  startPostgres();
  const psql = (args, input) => run(pgBin('psql'), ['-X', '-q', '-h', '127.0.0.1', '-p', String(PORTS.postgres), '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', ...args], { password: c.superPassword, input });
  psql(['-v', `authenticator_password=${c.authenticatorPassword}`, '-f', join(root, 'deploy/windows/native/bootstrap.sql')]);
  const applied = new Set(psql(['-At', '-c', 'SELECT name FROM extensions.mro_migrations']).split(/\r?\n/).filter(Boolean));
  const dir = join(root, 'deploy/local/migrations');
  for (const name of readdirSync(dir).filter((n) => n.endsWith('.sql')).sort()) {
    if (applied.has(name)) continue;
    console.log(`Atualizando banco: ${name}`);
    psql(['-1', '-f', join(dir, name), '-c', `INSERT INTO extensions.mro_migrations(name) VALUES ('${name.replace(/'/g, "''")}')`]);
  }
  psql(['-c', "NOTIFY pgrst, 'reload schema'"]);
  writePostgrestConfig(c);
  mkdirSync(join(state, 'storage'), { recursive: true });
  console.log('Banco local pronto. Nenhum dado existente foi apagado.');
}
export function appEnvironment(extra = {}) {
  const key = readFileSync(join(state, 'settings-key'), 'utf8').trim();
  return localEnvironment(nativeStatus(), key, { ...process.env, MRO_DEPLOYMENT_MODE: 'desktop', MRO_PUBLIC_AUTH_URL: 'http://localhost:8085', APP_ORIGIN: 'http://localhost:8085', ...extra });
}
function build() {
  const bun = process.env.MRO_BUN || 'bun';
  console.log('Instalando dependências do aplicativo...');
  run(bun, ['install', '--frozen-lockfile'], { stdio: 'inherit' });
  console.log('Preparando o aplicativo (pode levar alguns minutos)...');
  run(bun, ['run', 'build'], { stdio: 'inherit', env: { ...appEnvironment(), NITRO_PRESET: 'node-server', NODE_ENV: 'production' } });
  if (!existsSync(join(root, '.output', 'server', 'index.mjs'))) throw new Error('O aplicativo não foi gerado corretamente.');
}
if (process.argv[1]?.replace(/\\/g, '/').endsWith('native/setup.mjs')) {
  try {
    const cmd = process.argv[2];
    if (cmd === 'init') init();
    else if (cmd === 'build') build();
    else throw new Error('Use: node setup.mjs init|build');
  } catch (e) { console.error(e instanceof Error ? e.message : 'Falha na instalação local.'); process.exit(1); }
}
