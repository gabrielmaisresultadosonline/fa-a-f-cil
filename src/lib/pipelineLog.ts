import { isDesktopInstallation } from "./desktopEntry";
import { renderFetch } from "./renderAuth";
import { servidorUrl } from "./serverRender";

export const mb = (bytes: number) => `${Math.round(bytes / 1048576)}MB`;

/** Fire-and-forget milestone: browser console always, local render.log (Logs page) on the desktop install. */
export function pipelineLog(etapa: string) {
  console.info(`[MRO] ${etapa}`);
  if (!isDesktopInstallation()) return;
  void renderFetch(`${servidorUrl()}/media/client-log`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ etapa }) }).catch(() => {});
}
