// Run: node --test deploy/windows/desktop-device.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { desktopDevice, windowsName } from './desktop-device.mjs';

test('a mesma identificação do Windows produz a mesma impressão sem expor o valor original', async () => {
  const options = { platform: 'win32', release: '10.0.22631', machineName: 'PC-CLIENTE', readMachineId: async () => 'raw-machine-guid' };
  const first = await desktopDevice(options);
  const second = await desktopDevice(options);
  assert.equal(first.machineFingerprint, second.machineFingerprint);
  assert.match(first.machineFingerprint, /^[a-f0-9]{64}$/);
  assert.equal(JSON.stringify(first).includes('raw-machine-guid'), false);
  assert.deepEqual([first.machineName, first.osName, first.osVersion], ['PC-CLIENTE', 'Windows 11', '10.0.22631']);
});

test('máquinas diferentes não compartilham a impressão', async () => {
  const a = await desktopDevice({ platform: 'win32', release: '10.0.19045', readMachineId: async () => 'machine-a' });
  const b = await desktopDevice({ platform: 'win32', release: '10.0.19045', readMachineId: async () => 'machine-b' });
  assert.notEqual(a.machineFingerprint, b.machineFingerprint);
  assert.equal(a.osName, 'Windows 10');
});

test('falha fechada quando o Windows não fornece uma identificação', async () => {
  await assert.rejects(desktopDevice({ platform: 'win32', release: '10.0.19045', readMachineId: async () => '' }), /identificar este computador/);
  assert.equal(windowsName('10.0.22000'), 'Windows 11');
});
