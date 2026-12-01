import { describe, expect, it } from "vitest";
import { desktopEntryRedirect, isDesktopInstallation } from "./desktopEntry";

describe("local customer entry", () => {
  it("opens the dashboard instead of the sales page locally", () => {
    expect(desktopEntryRedirect("/", true)).toBe("/dashboard");
  });
  it("does not offer local account creation", () => {
    expect(desktopEntryRedirect("/cadastro", true)).toBe("/dashboard");
  });
  it("não abre planos no localhost, preservando a página do domínio", () => {
    expect(desktopEntryRedirect("/planos",true)).toBe("/dashboard");
    expect(desktopEntryRedirect("/planos",false)).toBeNull();
  });
  it("preserves sales and registration on the main domain", () => {
    expect(desktopEntryRedirect("/", false)).toBeNull();
    expect(desktopEntryRedirect("/cadastro", false)).toBeNull();
  });
  it("enables the local login only for a desktop build", () => {
    expect(isDesktopInstallation("desktop")).toBe(true);
    expect(isDesktopInstallation("vps")).toBe(false);
    expect(isDesktopInstallation("cloud")).toBe(false);
  });
});