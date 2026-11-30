export function desktopBuildOptions(
  status: { API_URL?: string; ANON_KEY?: string; PUBLISHABLE_KEY?: string; SERVICE_ROLE_KEY?: string; SECRET_KEY?: string },
  privateKey: string,
  base?: Record<string, string | undefined>,
): { envDefine: false; vite: { define: Record<string, string> } };