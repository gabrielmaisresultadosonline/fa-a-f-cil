import { describe, expect, it } from "vitest";
import { canPublishDesktop, desktopAllowed, desktopGenerationInput } from "./desktopPolicy";
describe("Acesso local de clientes", () => {
  it("exige cliente pagante, não libera conta de teste", () => {
    expect(desktopAllowed("starter", true)).toBe(true);
    expect(desktopAllowed("none", true)).toBe(false);
  });
  it("bloqueio central também recusa administrador", () => {
    expect(desktopAllowed("pro", false)).toBe(false);
    expect(desktopAllowed("none", false, true)).toBe(false);
  });
  it("amostra só é publicável com autorização e MP4", () => {
    expect(canPublishDesktop(false, "private/video.mp4")).toBe(false);
    expect(canPublishDesktop(true, null)).toBe(false);
    expect(canPublishDesktop(true, "private/video.mp4")).toBe(true);
  });
  it("envio omite tokens e cookies mesmo quando presentes no documento", () => {
    const data = desktopGenerationInput.parse({ installationId:"10000000-0000-4000-8000-000000000001", projectId:"10000000-0000-4000-8000-000000000002", name:"Teste", kind:"motion", width:1080, height:1920, duration:30, token:"private", cookies:"private", items:[] });
    expect(data).not.toHaveProperty("token"); expect(data).not.toHaveProperty("cookies"); expect(data.allowPublic).toBe(false);
  });
});