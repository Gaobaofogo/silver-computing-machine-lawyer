import type { ProxyOptions } from 'vite';

/**
 * Backend paths the dev server forwards to the API. Any path the app calls that is
 * missing here is answered by Vite with index.html instead (see dev-proxy.test.ts).
 */
export const apiProxy = (target: string): Record<string, ProxyOptions> => ({
  // Cadastros chamam /api/...; backend serve sem prefixo.
  '^/api/(.*)$': { target, changeOrigin: true, rewrite: (p) => p.replace(/^\/api/, '') },
  '/reports': { target, changeOrigin: true },
  '/auth': { target, changeOrigin: true },
  '/me': { target, changeOrigin: true },
  '/processos': { target, changeOrigin: true },
  '/movimentos': { target, changeOrigin: true },
  '/clientes': { target, changeOrigin: true },
  '/reclamados': { target, changeOrigin: true },
  '/escritorios': { target, changeOrigin: true },
  '/vinculos': { target, changeOrigin: true },
  '/admin': { target, changeOrigin: true },
  '/users': { target, changeOrigin: true },
});
