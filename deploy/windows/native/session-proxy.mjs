// Node-only session/proxy helpers; never return or log credential values.
export const isRefreshRequest = (path, method, grant) => path === '/auth/v1/token' && method === 'POST' && grant === 'refresh_token';
export function authClaims(bearer, apikey, verify, refreshing = false) {
  // A refresh token is the credential for rotation; an expired access header must not prevent it.
  return refreshing ? verify(apikey) : verify(bearer || apikey);
}
export function failureCode(error) {
  const code = error?.cause?.code || error?.code;
  return typeof code === 'string' && /^[A-Z][A-Z0-9_]{1,50}$/.test(code) ? code : error?.name === 'TimeoutError' ? 'TIMEOUT' : 'UNKNOWN';
}
export function proxyFailure(error) {
  if (error?.status) return { status: error.status, message: error.message, code: failureCode(error) };
  if (error?.codigo === 'central_unreachable') return { status: 503, message: 'Sem conexão com motionmro.com.br. O vídeo original foi preservado; confira a internet e tente novamente.', code: 'CENTRAL_UNREACHABLE' };
  if (error?.message === 'fetch failed' || error?.name === 'TimeoutError' || failureCode(error) !== 'UNKNOWN') return { status: 503, message: 'Um serviço local não respondeu. Abra Logs para identificar o serviço e tente novamente sem reenviar o original.', code: failureCode(error) };
  return { status: 403, message: error?.message || 'Acesso não confirmado.', code: 'ACCESS_DENIED' };
}
export function singleFlight() {
  const pending = new Map();
  return (key, operation) => {
    if (pending.has(key)) return pending.get(key);
    const task = Promise.resolve().then(operation).finally(() => pending.delete(key));
    pending.set(key, task);
    return task;
  };
}