import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Alvo do proxy de API: no compose é o serviço `api`; em dev no host é localhost.
const apiTarget = process.env.API_PROXY_TARGET ?? 'http://localhost:8000';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      // Cadastros chamam /api/...; backend serve sem prefixo.
      '^/api/(.*)$': { target: apiTarget, changeOrigin: true, rewrite: (p) => p.replace(/^\/api/, '') },
      '/reports': { target: apiTarget, changeOrigin: true },
      '/auth': { target: apiTarget, changeOrigin: true },
      '/me': { target: apiTarget, changeOrigin: true },
      '/processos': { target: apiTarget, changeOrigin: true },
      '/movimentos': { target: apiTarget, changeOrigin: true },
      '/clientes': { target: apiTarget, changeOrigin: true },
      '/reclamados': { target: apiTarget, changeOrigin: true },
      '/escritorios': { target: apiTarget, changeOrigin: true },
      '/vinculos': { target: apiTarget, changeOrigin: true },
      '/admin': { target: apiTarget, changeOrigin: true },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/setupTests.ts'],
    globals: true,
  },
});
