// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// Never set ssr.external or resolve.external: the Worker has no runtime module resolution, so
// the build fails. Never add compression (compressPublicAssets, vite-plugin-compression):
// hosting already compresses at the edge.
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { desktopBuildOptions } from "./deploy/desktop-build.mjs";
import { nativeStatus, state } from "./deploy/windows/native/common.mjs";

const desktopOptions = process.env['MRO_DEPLOYMENT_MODE'] === 'desktop'
  ? desktopBuildOptions(nativeStatus(), readFileSync(join(state, 'settings-key'), 'utf8').trim(), process.env)
  : {};

export default defineConfig({
  ...desktopOptions,
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
});
