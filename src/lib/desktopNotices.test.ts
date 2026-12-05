import { describe, it, expect } from "vitest";
import { noticeDue, noticeTargets, safeNoticeLink, deliveredOnline, noticeInput } from "./desktopNotices";
import { desktopControl, type ControlLicense } from "./desktopControl";
const now = Date.parse("2026-12-05T12:00:00Z");
const base = { expires_at: "2026-12-10T00:00:00Z", repeat_each_session: false };
describe("avisos no canto da tela", () => {
  it("envia só para os destinatários escolhidos", () => {
    expect(noticeTargets({ audience: "all", user_ids: [] }, "a")).toBe(true);
    expect(noticeTargets({ audience: "users", user_ids: ["b"] }, "a")).toBe(false);
  });
  it("aviso de uma vez para de chegar depois de aparecer; o de cada sessão continua até vencer", () => {
    expect(noticeDue(base, null, now)).toBe(true);
    expect(noticeDue(base, { shown_at: null, closed_at: null }, now)).toBe(true);
    expect(noticeDue(base, { shown_at: "x", closed_at: null }, now)).toBe(false);
    expect(noticeDue({ ...base, repeat_each_session: true }, { shown_at: "x", closed_at: "x" }, now)).toBe(true);
    expect(noticeDue({ ...base, expires_at: "2026-12-01T00:00:00Z" }, null, now)).toBe(false);
  });
  it("marca online quando o computador recebe em até 3 minutos", () => {
    expect(deliveredOnline("2026-12-05T11:58:30Z", now)).toBe(true);
    expect(deliveredOnline("2026-12-05T10:00:00Z", now)).toBe(false);
  });
  it("aceita só links https ou telas do MotionMRO", () => {
    expect(safeNoticeLink("/aulas")).toBe("/aulas");
    expect(safeNoticeLink("https://motionmro.com.br/x")).toBe("https://motionmro.com.br/x");
    expect(safeNoticeLink("http://x.com")).toBe("");
    expect(safeNoticeLink("javascript:alert(1)")).toBe("");
    expect(safeNoticeLink("//evil.com")).toBe("");
    expect(noticeInput.safeParse({ title: "Oi", audience: "users", userIds: [] }).success).toBe(false);
  });
});
describe("código promocional travado", () => {
  const trial: ControlLicense = { enabled: true, plan_type: "mensal", expires_at: "2026-12-12T00:00:00Z", access_status: "active", block_reason: "", message: "", message_id: null, trial_code_id: "c1", trial_code: { enabled: false, blocked_message: "Compre um plano" } };
  it("bloqueia todos com o aviso definido no Admin", () => {
    expect(desktopControl(trial, false, now)).toMatchObject({ allowed: false, reason: "Compre um plano" });
  });
  it("código liberado mantém o teste ativo", () => {
    expect(desktopControl({ ...trial, trial_code: { enabled: true, blocked_message: "" } }, false, now).allowed).toBe(true);
  });
});
