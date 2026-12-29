import { useQuery } from '@tanstack/react-query';
import { useCurrentOffice } from '../../contexts/OfficeContext';
import { apiFetch } from '../../lib/api';

/** Prefixo da chave; `invalidatePublicacoes` atualiza por ele. */
export const pendentesKey = ['publicacoes-pendentes'] as const;

/**
 * Quantas Publicações estão Pendentes no Escritório ativo, ou `null` se não dá para saber.
 * Atualiza ao trocar de Escritório, por `invalidatePublicacoes` e quando a janela volta ao
 * foco depois de 5 minutos. Serve fora da tela da rota, que continua montada numa troca.
 */
export const usePendentes = (): number | null => {
  const { currentVinculo, switching } = useCurrentOffice();
  const { data, isError } = useQuery({
    queryKey: [...pendentesKey, currentVinculo?.escritorio_id],
    // Sem `situacao` a API conta as pendentes.
    queryFn: async () => (await apiFetch<{ total?: number }>('/publicacoes?limit=0')).total ?? null,
    enabled: currentVinculo !== null && !switching,
    staleTime: 300000, // 5 min
  });
  return isError ? null : data ?? null;
};
