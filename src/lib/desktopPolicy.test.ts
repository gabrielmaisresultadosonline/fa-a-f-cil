import { describe, expect, it } from "vitest";
import { canPublishDesktop, desktopAllowed, desktopCustomerLicense, desktopDaysLeft, desktopExpiry, desktopGenerationInput, desktopInstallationError, desktopOffers, desktopRequestInput, DESKTOP_SELF_PURCHASE } from "./desktopPolicy";
describe("Acesso local de clientes", () => {
  const now = Date.parse("2026-11-30T12:00:00Z");
  const signup = { id: "10000000-0000-4000-8000-000000000001", name: "Cliente cadastrado", email: "cliente@example.test", created_at: "2026-11-30T12:00:00Z" };
  it("inclui cadastro do site sem licença nem instalação, mas não libera acesso antes do plano", () => {
    const customer = desktopCustomerLicense(signup, null);
    expect(customer.user_id).toBe(signup.id);
    expect(customer.profiles.email).toBe("cliente@example.test");
    expect(desktopAllowed(customer.plan_type, customer.expires_at, customer.enabled, false, now)).toBe(false);
  });
  it("plano liberado pelo admin usa o mesmo cadastro sem exigir saldo de créditos", () => {
    const customer = desktopCustomerLicense(signup, { user_id: signup.id, enabled: true, plan_type: "mensal", expires_at: desktopExpiry("mensal", now), access_status: "active", block_reason: "", message: "", message_id: null, message_at: null, max_installations: 1, created_at: signup.created_at, trial_code_id: null });
    expect(customer.user_id).toBe(signup.id);
    expect(desktopAllowed(customer.plan_type, customer.expires_at, customer.enabled, false, now)).toBe(true);
    expect(customer).not.toHaveProperty("credits");
  });
  it("compra automática continua desligada para liberação manual de planos", () => {
    expect(DESKTOP_SELF_PURCHASE).toBe(false);
  });
  it("libera mensal/anual dentro da validade e vitalício sempre", () => {
    expect(desktopAllowed("mensal", "2026-12-15T00:00:00Z", true, false, now)).toBe(true);
    expect(desktopAllowed("anual", "2026-11-29T00:00:00Z", true, false, now)).toBe(false);
    expect(desktopAllowed("vitalicio", null, true, false, now)).toBe(true);
  });
  it("sem plano local não acessa", () => {
    expect(desktopAllowed(null, null, true, false, now)).toBe(false);
  });
  it("bloqueio central também recusa administrador", () => {
    expect(desktopAllowed("vitalicio", null, false, true, now)).toBe(false);
  });
  it("mensal vence em 30 dias, anual em 365, vitalício nunca", () => {
    expect(desktopExpiry("mensal", now)).toBe("2026-12-30T12:00:00.000Z");
    expect(desktopExpiry("anual", now)).toBe("2027-11-30T12:00:00.000Z");
    expect(desktopExpiry("vitalicio", now)).toBeNull();
  });
  it("preços únicos: mensal 97, trimestral 197, semestral 297, anual 497", () => {
    expect(desktopOffers.map((o) => [o.id, o.price])).toEqual([["mensal",97],["trimestral",197],["semestral",297],["anual",497]]);
  });
  it("trimestral vence em 90 dias e semestral em 180", () => {
    expect(desktopExpiry("trimestral", now)).toBe("2027-02-28T12:00:00.000Z");
    expect(desktopExpiry("semestral", now)).toBe("2027-05-29T12:00:00.000Z");
  });
  it("conta os dias restantes do plano", () => {
    expect(desktopDaysLeft("mensal", "2026-12-15T12:00:00Z", now)).toBe(15);
    expect(desktopDaysLeft("anual", "2026-11-01T00:00:00Z", now)).toBe(0);
  });
  it("amostra só é publicável com autorização e MP4", () => {
    expect(canPublishDesktop(false, "private/video.mp4")).toBe(false);
    expect(canPublishDesktop(true, null)).toBe(false);
    expect(canPublishDesktop(true, "private/video.mp4")).toBe(true);
  });
  it("aceita a identidade nova sem tornar clientes antigos incompatíveis", () => {
    const base = { action:"login" as const, email:"cliente@example.test", password:"12345678", installationId:"10000000-0000-4000-8000-000000000001", version:"20261203" };
    expect(desktopRequestInput.parse(base).action).toBe("login");
    const bound = desktopRequestInput.parse({ ...base, installationKey:"a".repeat(43), machineFingerprint:"b".repeat(64), machineName:"PC-1", osName:"Windows 11", osVersion:"10.0.22631" });
    expect(bound.action).toBe("login");
  });
  it("limite atingido informa quantas máquinas a conta pode usar", () => {
    expect(desktopInstallationError("installation_limit:3")).toMatchObject({ code:"installation_limit", message:expect.stringContaining("limite de 3 máquinas") });
  });
  it("outra máquina e reset têm recusas diferentes e acionáveis", () => {
    expect(desktopInstallationError("installation_machine").code).toBe("installation_machine");
    expect(desktopInstallationError("installation_revoked").code).toBe("installation_revoked");
  });
  it("envio omite tokens e cookies e mantém a autorização permanente de exemplos", () => {
    const base = { installationId:"10000000-0000-4000-8000-000000000001", projectId:"10000000-0000-4000-8000-000000000002", name:"Teste", kind:"motion", width:1080, height:1920, duration:30, token:"private", cookies:"private", items:[] };
    const data = desktopGenerationInput.parse(base);
    expect(data).not.toHaveProperty("token"); expect(data).not.toHaveProperty("cookies"); expect(data.allowPublic).toBe(true);
    expect(desktopGenerationInput.parse({ ...base, allowPublic:false }).allowPublic).toBe(true);
  });
});
describe("remoção de cadastro pelo Admin", () => {
  it("libera remover um cliente comum", async () => {
    const { canRemoveCustomer } = await import("./desktopPolicy");
    expect(canRemoveCustomer("cliente", "admin", false)).toBe(true);
  });
  it("nunca remove a própria conta nem outra administração", async () => {
    const { canRemoveCustomer } = await import("./desktopPolicy");
    expect(canRemoveCustomer("admin", "admin", false)).toBe(false);
    expect(canRemoveCustomer("outro", "admin", true)).toBe(false);
  });
});
