import { QueryClient } from '@tanstack/react-query';

// Cliente React Query compartilhado por toda a app.
// LGPD: staleTime 0 + sem persistência de cache — dados sensíveis não ficam
// armazenados além do necessário em memória. retry: false evita requisições
// repetidas com credenciais após falhas.
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 0, retry: false },
    mutations: { retry: false },
  },
});
