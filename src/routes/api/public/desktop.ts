import { createFileRoute } from "@tanstack/react-router";
export const Route=createFileRoute("/api/public/desktop")({server:{handlers:{POST:async({request})=>{
  const {desktopApi}=await import("@/lib/desktop.server");return desktopApi(request);
}}}});