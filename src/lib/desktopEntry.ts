/** Build-time public deployment mode, identical during SSR and hydration. */
export function isDesktopInstallation(mode = import.meta.env['VITE_MRO_DEPLOYMENT_MODE']) {
  return mode === "desktop";
}

export function desktopEntryRedirect(path: string, desktop: boolean) {
  return desktop && ["/", "/cadastro", "/planos"].includes(path) ? "/dashboard" : null;
}