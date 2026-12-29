import type { IncomingMessage } from 'node:http';
import type { ProxyOptions } from 'vite';

/**
 * A browser loading a page (hard reload, pasted link) asks for HTML; the app's own
 * calls go through fetch and don't. SPA routes such as /processos/123 share a prefix
 * with the API, so page loads must get index.html instead of being proxied.
 */
const servePageLoadsFromSpa = (req: IncomingMessage): string | undefined =>
  req.headers.accept?.includes('text/html') ? '/index.html' : undefined;

/**
 * Backend paths the dev server forwards to the API. Any path the app calls that is
 * missing here is answered by Vite with index.html instead (see dev-proxy.test.ts).
 */
export const apiProxy = (target: string): Record<string, ProxyOptions> => {
  const toApi: ProxyOptions = { target, changeOrigin: true, bypass: servePageLoadsFromSpa };
  return {
    // Cadastros chamam /api/...; backend serve sem prefixo.
    '^/api/(.*)$': { ...toApi, rewrite: (p) => p.replace(/^\/api/, '') },
    '/reports': toApi,
    '/auth': toApi,
    '/me': toApi,
    '/processos': toApi,
    '/movimentos': toApi,
    '/publicacoes': toApi,
    '/painel': toApi,
    '/clientes': toApi,
    '/reclamados': toApi,
    '/escritorios': toApi,
    '/vinculos': toApi,
    '/users': toApi,
    // Só a API de auditoria: as demais /admin/* são telas do SPA.
    '/admin/logs_acesso': toApi,
  };
};
