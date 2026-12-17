/**
 * useVinculosEscritorio — os Vínculos de um Escritório, achados pelo usuário
 * (GET /vinculos/escritorio/{id}), para a tela Usuários.
 */
import { useCallback, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../../lib/api';
import type { Vinculo } from '../../contexts/OfficeContext';

interface VinculosResponse { vinculos: Vinculo[] }

export type VinculosStatus = 'sem-escritorio' | 'carregando' | 'erro' | 'pronto';

export interface VinculosEscritorio {
  status: VinculosStatus;
  error: unknown;
  /** Vínculo do usuário neste Escritório. Só responde com `status` "pronto". */
  vinculoDe: (userId: string) => Vinculo | undefined;
}

const queryKey = (escritorioId: string | null) => ['vinculos-escritorio', escritorioId];

/** `escritorioId` null (sem escritório atual) não faz pedido. */
export const useVinculosEscritorio = (escritorioId: string | null): VinculosEscritorio => {
  const query = useQuery({
    queryKey: queryKey(escritorioId),
    queryFn: async () => {
      const body = await apiFetch<VinculosResponse>(`/vinculos/escritorio/${encodeURIComponent(escritorioId ?? '')}`);
      if (!Array.isArray(body?.vinculos)) throw new Error('Resposta inesperada do servidor.');
      return body.vinculos;
    },
    enabled: escritorioId !== null,
  });

  let status: VinculosStatus = 'pronto';
  if (escritorioId === null) status = 'sem-escritorio';
  else if (query.isError) status = 'erro'; // também quando só a recarga falhou: os dados antigos podem estar errados
  else if (query.isPending) status = 'carregando';

  const porUsuario = useMemo(
    () => new Map((status === 'pronto' ? query.data ?? [] : []).map((v) => [v.user_id, v])),
    [status, query.data],
  );
  const vinculoDe = useCallback((userId: string) => porUsuario.get(userId), [porUsuario]);

  return { status, error: query.error, vinculoDe };
};
