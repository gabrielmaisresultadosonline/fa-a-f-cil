/** Regenerating a single scene of a finished production is reserved for accounts with an active paid plan. */
export const REGEN_BLOCKED_MESSAGE = "Regenerar cena é exclusivo para clientes com plano ativo.";
export function canRegenerateScene(plan: string | null | undefined) { return !!plan && plan !== "none"; }
