import { z } from "zod";

export const desktopPlans = ["mensal", "anual", "vitalicio"] as const;
export type DesktopPlan = (typeof desktopPlans)[number];
/** Localhost access needs an admin-granted monthly, yearly or lifetime plan that has not expired. */
export function desktopAllowed(planType: string | null | undefined, expiresAt: string | null | undefined, enabled: boolean, admin = false, now = Date.now()) {
  if (!enabled) return false;
  if (admin) return true;
  if (!desktopPlans.includes(planType as DesktopPlan)) return false;
  if (planType === "vitalicio") return true;
  return !!expiresAt && new Date(expiresAt).getTime() > now;
}
/** Expiry for a plan granted now: 30 days monthly, 365 yearly, none for lifetime. */
export function desktopExpiry(plan: DesktopPlan, from = Date.now()) {
  return plan === "vitalicio" ? null : new Date(from + (plan === "mensal" ? 30 : 365) * 86400000).toISOString();
}
export function canPublishDesktop(consent: boolean, path: string | null) { return consent && !!path; }
export const desktopGenerationInput = z.object({
  installationId: z.uuid(), projectId: z.uuid(), name: z.string().max(200),
  kind: z.enum(["motion", "overlay"]), width: z.number().int().min(100).max(8000),
  height: z.number().int().min(100).max(8000), duration: z.number().positive().max(600),
  allowPublic: z.boolean().default(false),
  items: z.array(z.object({ label: z.string().max(500), duration: z.number().min(0).max(600),
    html: z.string().max(300000), rejected: z.string().max(300000).default("") })).max(200),
});
export const desktopRequestInput = z.discriminatedUnion("action", [
  z.object({ action: z.literal("login"), email: z.email().max(254), password: z.string().min(8).max(200), installationId: z.uuid(), version: z.string().min(1).max(80) }),
  z.object({ action: z.literal("refresh"), refreshToken: z.string().min(10).max(4096) }),
  z.object({ action: z.literal("check"), studioActive:z.boolean().default(false), installationId: z.uuid(), version: z.string().min(1).max(80) }),
  z.object({ action: z.literal("consent"), installationId: z.uuid(), enabled: z.boolean() }),
  desktopGenerationInput.extend({ action: z.literal("generation") }),
  z.object({ action: z.literal("upload"), installationId: z.uuid(), projectId: z.uuid(), renderId: z.uuid(), bytes: z.number().int().min(12).max(512 * 1024 * 1024) }),
  z.object({ action: z.literal("uploaded"), installationId: z.uuid(), projectId: z.uuid(), renderId: z.uuid() }),
]);