// Host-only Vite configuration: never import this module into src/.
import { localEnvironment } from './local-env.mjs';

export function desktopBuildOptions(status, privateKey, base = {}) {
  const env = localEnvironment(status, privateKey, {
    ...base,
    MRO_DEPLOYMENT_MODE: 'desktop',
    MRO_PUBLIC_AUTH_URL: 'http://localhost:8085',
    APP_ORIGIN: 'http://localhost:8085',
  });
  // Explicit defines win over .env files retained from older installations and
  // keep the client/SSR on the SAME machine-local backend and deployment mode.
  const define = Object.fromEntries(Object.entries(env)
    .filter(([key]) => key.startsWith('VITE_'))
    .map(([key, value]) => [`import.meta.env.${key}`, JSON.stringify(value)]));
  return { envDefine: false, vite: { define } };
}