import { createFileRoute } from "@tanstack/react-router";
export const Route=createFileRoute("/api/public/desktop-showcase")({server:{handlers:{GET:async()=>{
  const {publicDesktopShowcase}=await import("@/lib/desktop.server");return Response.json(await publicDesktopShowcase(),{headers:{"Cache-Control":"no-store"}});
}}}});