// Vitrine pública: cópia permanente do MP4 concluído, servida só enquanto o registro está visível.
import { copyFile, mkdir, rm, stat } from "node:fs/promises";
import { createReadStream } from "node:fs";
import { join } from "node:path";
import { validJobId } from "./jobs.mjs";

const rest = (path, init = {}) => fetch(`${process.env.AUTH_URL}/rest/v1/${path}`, { ...init, headers: { apikey: process.env.AUTH_PUBLISHABLE_KEY, "Content-Type": "application/json", ...(init.headers || {}) }, signal: AbortSignal.timeout(8000) });

export class Showcase {
  constructor(dataDir) { this.dir = join(dataDir, "showcase"); }
  async init() { await mkdir(this.dir, { recursive: true }); }
  file(id) { if (!validJobId(id)) throw new Error("Vídeo inválido."); return join(this.dir, `${id}.mp4`); }
  /** Registers with the customer's own session at submit time; failure never blocks the render. */
  async register(user, id, project, m) {
    const r = await rest("rpc/register_showcase", { method: "POST", headers: { Authorization: user.bearer }, body: JSON.stringify({ p_id: id, p_project: m.projectId, p_kind: project.kind, p_width: m.largura, p_height: m.altura, p_duration: m.duracao }) });
    if (!r.ok) console.warn("Vitrine: registro recusado", r.status);
  }
  async keep(id, finalMp4) { await copyFile(finalMp4, this.file(id)); }
  async exists(id) { try { return (await stat(this.file(id))).isFile(); } catch { return false; } }
  /** Visible ids come from the database with the public key, so hidden or removed rows are never served. */
  async visible(limit = 24) {
    const r = await rest(`showcase_videos?hidden=eq.false&select=id,kind,width,height,duration,created_at&order=created_at.desc&limit=${limit * 2}`);
    if (!r.ok) return [];
    const rows = await r.json(); const out = [];
    for (const row of rows) { if (out.length >= limit) break; if (await this.exists(row.id)) out.push(row); }
    return out;
  }
  async isVisible(id) {
    if (!validJobId(id)) return false;
    const r = await rest(`showcase_videos?id=eq.${id}&hidden=eq.false&select=id&limit=1`);
    return r.ok && (await r.json()).length > 0 && this.exists(id);
  }
  async remove(id) { await rm(this.file(id), { force: true }); }
  async stream(req, res, id) {
    const file = this.file(id); const { size } = await stat(file);
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || "");
    let start = 0, end = size - 1, status = 200;
    if (range && (range[1] || range[2])) {
      start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
      end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
      if (start > end || start >= size) { res.writeHead(416, { "Content-Range": `bytes */${size}` }); return res.end(); }
      status = 206;
    }
    res.writeHead(status, { "Content-Type": "video/mp4", "Accept-Ranges": "bytes", "Content-Length": end - start + 1, "Cache-Control": "public, max-age=300", ...(status === 206 ? { "Content-Range": `bytes ${start}-${end}/${size}` } : {}) });
    const s = createReadStream(file, { start, end }); s.on("error", () => res.destroy()); res.on("close", () => s.destroy()); s.pipe(res);
  }
}
