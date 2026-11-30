export const state: string;
export function nativeStatus(): { API_URL: string; ANON_KEY: string; SERVICE_ROLE_KEY: string };export const PORTS: { gateway: number; postgres: number; postgrest: number; app: number; render: number; bridge: number };

export function cleanEnv(env?: Record<string, string | undefined>): Record<string, string | undefined>;
export function pgBinDir(): string;
export const STATUS_DLL_NOT_FOUND: number;
