// Gadget notice relay: the bridge writes pending notices for tray.ps1 (notice-gadget) and forwards its events to the central server.
import { mkdir, readdir, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** Only https links or in-app paths ever reach the gadget; in-app paths open on this PC's localhost. */
export function gadgetLink(raw) {
  const v = String(raw || '').trim();
  if (/^\/(?!\/)[\w\-./?=&%#]*$/.test(v)) return 'http://localhost:8085' + v;
  try { const u = new URL(v); return u.protocol === 'https:' ? u.toString() : ''; } catch { return ''; }
}
export function sanitizeNotice(n) {
  if (!n || !ID.test(String(n.id))) return null;
  const text = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, max);
  const image = String(n.imageUrl || '').startsWith('https://') ? String(n.imageUrl).slice(0, 500) : '';
  return { id: n.id, title: text(n.title, 80), body: text(n.body, 400), imageUrl: image, buttonText: text(n.buttonText, 30), buttonUrl: gadgetLink(n.buttonUrl), durationSeconds: Math.max(0, Math.min(3600, Number(n.durationSeconds) || 0)) };
}
export function createNoticeRelay(state, send) {
  const dir = join(state, 'notices'), events = join(dir, 'events');
  const shown = new Set(); // per session: "each session" notices appear again only after the PC/server restarts
  let latest = [];
  async function writePending() {
    await mkdir(events, { recursive: true });
    const pending = latest.filter((n) => !shown.has(n.id));
    await writeFile(join(dir, 'pending.json.tmp'), JSON.stringify(pending), 'utf8');
    await rename(join(dir, 'pending.json.tmp'), join(dir, 'pending.json'));
  }
  return {
    async update(notices) { latest = (Array.isArray(notices) ? notices : []).map(sanitizeNotice).filter(Boolean); await writePending(); },
    async flush() {
      let names = []; try { names = await readdir(events); } catch { return; }
      for (const name of names) {
        const m = name.match(/^([0-9a-f-]{36})-(shown|closed|clicked)\.evt$/);
        if (!m || !ID.test(m[1])) { await unlink(join(events, name)).catch(() => {}); continue; }
        try { await send(m[1], m[2]); await unlink(join(events, name)); if (m[2] === 'shown') { shown.add(m[1]); await writePending(); } }
        catch { /* offline: retried on the next flush */ }
      }
    },
    shown,
  };
}
