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
        prepared.push('-/filter_complex', basename(file));
      } else if (isAbsolute(arg)) {
        const local = relative(root, arg);
        prepared.push(local && !local.startsWith('..') && !isAbsolute(local) ? local : arg);
      } else prepared.push(arg);
    }
    try {
      return await execute(prepared);
    } catch (error) {
      // Older FFmpeg versions lack file-valued options. Retry only a parser
      // rejection, never an encoding failure (which may have produced output).
      const message = error instanceof Error ? error.message : '';
      if (!prepared.includes('-/filter_complex') || !/Unrecognized option ['"]\/?filter_complex['"]/.test(message)) throw error;
      return await execute(prepared.map(arg => arg === '-/filter_complex' ? '-filter_complex_script' : arg));
    }
  } finally {
    await Promise.all(files.map(file => rm(file, { force: true })));
  }
}