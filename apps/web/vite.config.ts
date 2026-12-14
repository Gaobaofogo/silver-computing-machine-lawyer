import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { apiProxy } from './dev-proxy';

// Alvo do proxy de API: no compose é o serviço `api`; em dev no host é localhost.
const apiTarget = process.env.API_PROXY_TARGET ?? 'http://localhost:8000';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: apiProxy(apiTarget),
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/setupTests.ts'],
    globals: true,
  },
});
