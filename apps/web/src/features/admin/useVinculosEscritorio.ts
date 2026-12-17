/**
 * useVinculosEscritorio — os Vínculos de um Escritório, achados pelo usuário
 * (GET /vinculos/escritorio/{id}), para a tela Usuários.
 */
import { useCallback, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../../lib/api';
import { useCurrentOffice, type Vinculo } from '../../contexts/OfficeContext';
import { useAuth } from '../auth/useAuth';

interface VinculosResponse { vinculos: Vinculo[] }

export type VinculosStatus = 'no-office' | 'loading' | 'error' | 'ready';

export interface VinculosEscritorio {
  status: VinculosStatus;
  error: unknown;
  /** Vínculo do usuário neste Escritório. Só responde com `status` "ready". */
  vinculoOf: (userId: string) => Vinculo | undefined;
  /** Depois de criar um Vínculo na API: a linha muda na hora e os Vínculos são recarregados. */
  onCreated: (vinculo: Vinculo) => void;
  /** Depois de remover um Vínculo na API: idem. */
  onRemoved: (vinculo: Vinculo) => void;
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

  const qc = useQueryClient();
  const { user } = useAuth();
  const { refresh: refreshOffices } = useCurrentOffice();
  const applyChange = (vinculo: Vinculo, change: (current: Vinculo[]) => Vinculo[]) => {
    const key = queryKey(vinculo.escritorio_id);
    qc.setQueryData<Vinculo[]>(key, (current) => current && change(current));
    void qc.invalidateQueries({ queryKey: key });
    // O Vínculo do próprio admin também decide o seletor e o cartão da sidebar.
    if (vinculo.user_id === user?.user_id) void refreshOffices();
  };
  const onCreated = (vinculo: Vinculo) => applyChange(vinculo, (current) => [...current, vinculo]);
  const onRemoved = (vinculo: Vinculo) =>
    applyChange(vinculo, (current) => current.filter((v) => v.vinculo_id !== vinculo.vinculo_id));

  let status: VinculosStatus = 'ready';
  if (escritorioId === null) status = 'no-office';
  else if (query.isError) status = 'error'; // também quando só a recarga falhou: os dados antigos podem estar errados
  else if (query.isPending) status = 'loading';

  const byUser = useMemo(
    () => new Map((status === 'ready' ? query.data ?? [] : []).map((v) => [v.user_id, v])),
    [status, query.data],
  );
  const vinculoOf = useCallback((userId: string) => byUser.get(userId), [byUser]);

  return { status, error: query.error, vinculoOf, onCreated, onRemoved };
};
