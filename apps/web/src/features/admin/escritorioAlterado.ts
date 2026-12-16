import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../../lib/api';
import { useCurrentOffice } from '../../contexts/OfficeContext';

/** Envia o logo do Escritório (multipart, campo `arquivo`). */
export const enviarLogoDoEscritorio = (escritorioId: string, arquivo: File) => {
  const body = new FormData();
  body.append('arquivo', arquivo);
  return apiFetch(`/escritorios/${encodeURIComponent(escritorioId)}/logo`, { method: 'PUT', body });
};

/**
 * Recarrega tudo que mostra um Escritório depois que ele mudou: os caches do React Query
 * (seletor, lista paginada, o próprio Escritório) e o contexto do Escritório atual, que não é
 * React Query (sidebar). Nunca rejeita: a operação já deu certo, dados velhos não são um erro dela.
 */
export const useEscritorioAlterado = () => {
  const qc = useQueryClient();
  const { refresh: refreshOffices } = useCurrentOffice();
  return useCallback(
    async (escritorioId: string) => {
      try {
        await Promise.all([
          qc.invalidateQueries({ queryKey: ['escritorios'] }),
          qc.invalidateQueries({ queryKey: ['entity-list', '/escritorios'] }),
          qc.invalidateQueries({ queryKey: ['escritorio', escritorioId] }),
          refreshOffices(),
        ]);
      } catch {
        // Falha ao recarregar não desfaz o que foi salvo; a próxima leitura traz os dados novos.
      }
    },
    [qc, refreshOffices],
  );
};
