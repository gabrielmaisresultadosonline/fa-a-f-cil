import { randomUUID } from 'node:crypto';
import { writeFile, rm } from 'node:fs/promises';
import { basename, isAbsolute, relative, resolve } from 'node:path';

// Keep graphs off the Windows command line, including audio mixes and both render engines.
export async function withFfmpegArgs(args, cwd, execute) {
  const root = resolve(cwd || '.');
  const files = [];
  const prepared = [];
  try {
    for (let i = 0; i < args.length; i++) {
      const arg = args[i];
      if (arg === '-filter_complex' && typeof args[i + 1] === 'string') {
        const file = resolve(root, `filters-${randomUUID()}.txt`);
        files.push(file);
        await writeFile(file, args[++i], { encoding: 'utf8', mode: 0o600 });
        prepared.push('-filter_complex_script', basename(file));
      } else if (isAbsolute(arg)) {
        const local = relative(root, arg);
        prepared.push(local && !local.startsWith('..') && !isAbsolute(local) ? local : arg);
      } else prepared.push(arg);
    }
    return await execute(prepared);
  } finally {
    await Promise.all(files.map(file => rm(file, { force: true })));
  }
}