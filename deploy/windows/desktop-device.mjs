// Stable Windows identity for central installation limits; raw MachineGuid never leaves this PC.
import os from 'node:os';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

function windowsMachineGuid() {
  return new Promise((resolve, reject) => {
    execFile('reg.exe', ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid'], { windowsHide: true, timeout: 5000, maxBuffer: 8192 }, (error, stdout) => {
      if (error) return reject(error);
      const match = String(stdout).match(/MachineGuid\s+REG_SZ\s+([0-9a-f-]{36})/i);
      if (!match) return reject(new Error('MachineGuid ausente'));
      resolve(match[1]);
    });
  });
}

export function windowsName(release) {
  const [major, minor, build] = String(release).split('.').map(Number);
  if (major === 10 && build >= 22000) return 'Windows 11';
  if (major === 10) return 'Windows 10';
  return `Windows ${major || ''}.${minor || 0}`.trim();
}

export async function desktopDevice(options = {}) {
  const platform = options.platform ?? os.platform();
  const release = options.release ?? os.release();
  const machineName = String(options.machineName ?? os.hostname()).slice(0, 120);
  let raw;
  if (platform === 'win32') raw = await (options.readMachineId ?? windowsMachineGuid)();
  else raw = await (options.readMachineId ?? (() => readFile('/etc/machine-id', 'utf8')))();
  const normalized = String(raw).trim();
  if (!normalized) throw new Error('Não foi possível identificar este computador. Execute o MotionMRO como o usuário do Windows e tente novamente.');
  return {
    machineFingerprint: createHash('sha256').update(`motionmro-machine-v1:${normalized}`).digest('hex'),
    machineName,
    osName: platform === 'win32' ? windowsName(release) : platform,
    osVersion: String(release).slice(0, 80),
  };
}
