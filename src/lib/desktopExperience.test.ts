import { describe, expect, it } from "vitest";
import { remainingDays, desktopSettingsLocked, DESKTOP_SUPPORT_URL } from "./desktopExperience";
describe("localhost", () => {
  it("mantém modelo e motor sem alteração pelo cliente", () => {
    expect(desktopSettingsLocked(true, {model:"outro"})).toBe(true);
    expect(desktopSettingsLocked(true, {engine:"ffmpeg"})).toBe(true);
    expect(desktopSettingsLocked(true, {})).toBe(false);
    expect(desktopSettingsLocked(false, {engine:"ffmpeg"})).toBe(false);
  });
  it("calcula validade sem dias negativos e aceita vitalício", () => {
    expect(remainingDays("2026-12-02T00:00:00Z", Date.parse("2026-11-30T00:00:00Z"))).toBe(2);
    expect(remainingDays("2026-11-29T00:00:00Z", Date.parse("2026-11-30T00:00:00Z"))).toBe(0);
    expect(remainingDays(null)).toBe(null);
  });
  it("direciona suporte ao número solicitado", () => {
    expect(DESKTOP_SUPPORT_URL).toBe("https://wa.me/555192835863?text=" + encodeURIComponent("Olá, vim pelo Motion MRO, estou precisando de suporte!"));
  });
});