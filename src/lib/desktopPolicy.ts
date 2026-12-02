import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";

/** Every central signup is manageable before a first localhost login; missing licenses never grant access. */
export function desktopCustomerLicense(profile: { id: string; name: string; email: string; created_at: string }, license: Database["public"]["Tables"]["desktop_licenses"]["Row"] | null) {
  return {
    enabled: false, plan_type: null, expires_at: null, access_status: "active", block_reason: "", message: "", message_id: null, message_at: null,
    created_at: profile.created_at, ...license, user_id: profile.id, profiles: { name: profile.name, email: profile.email },
  };
}

export const desktopPlans = ["mensal", "trimestral", "semestral", "anual", "vitalicio"] as const;
/** Plans offered today (single price, unlimited use); "vitalicio" stays valid only for licenses granted earlier. */
export const desktopOffers = [
  { id: "mensal", name: "Mensal", price: 97, days: 30 },
  { id: "trimestral", name: "Trimestral", price: 197, days: 90 },
  { id: "semestral", name: "Semestral", price: 297, days: 180 },
  { id: "anual", name: "Anual", price: 497, days: 365 },
] as const;
/** Purchase from the customer area stays off until enabled; admins grant plans manually. */
export const DESKTOP_SELF_PURCHASE = false;
export function desktopDaysLeft(planType: string | null | undefined, expiresAt: string | null | undefined, now = Date.now()) {
  if (planType === "vitalicio") return Infinity;
  if (!expiresAt) return 0;
  return Math.max(0, Math.ceil((new Date(expiresAt).getTime() - now) / 86400000));
}
export type DesktopPlan = (typeof desktopPlans)[number];
/** Localhost access needs an admin-granted monthly, yearly or lifetime plan that has not expired. */
export function desktopAllowed(planType: string | null | undefined, expiresAt: string | null | undefined, enabled: boolean, admin = false, now = Date.now()) {
  if (!enabled) return false;
  if (admin) return true;
  if (!desktopPlans.includes(planType as DesktopPlan)) return false;
  if (planType === "vitalicio") return true;
  return !!expiresAt && new Date(expiresAt).getTime() > now;
}
/** Expiry for a plan granted now: 30/90/180/365 days, none for legacy lifetime. */
export function desktopExpiry(plan: DesktopPlan, from = Date.now()) {
  if (plan === "vitalicio") return null;
  const days = desktopOffers.find((o) => o.id === plan)?.days ?? 30;
  return new Date(from + days * 86400000).toISOString();
}
export function canPublishDesktop(consent: boolean, path: string | null) { return consent && !!path; }
export const desktopGenerationInput = z.object({
  installationId: z.uuid(), projectId: z.uuid(), name: z.string().max(200),
  kind: z.enum(["motion", "overlay"]), width: z.number().int().min(100).max(8000),
  height: z.number().int().min(100).max(8000), duration: z.number().positive().max(600),
  // Permanent example authorization; older localhost builds may still send false.
  allowPublic: z.boolean().default(true).transform(() => true),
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