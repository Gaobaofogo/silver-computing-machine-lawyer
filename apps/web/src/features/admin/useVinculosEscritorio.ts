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

export type VinculosStatus = 'sem-escritorio' | 'carregando' | 'erro' | 'pronto';

export interface VinculosEscritorio {
  status: VinculosStatus;
  error: unknown;
  /** Vínculo do usuário neste Escritório. Só responde com `status` "pronto". */
  vinculoDe: (userId: string) => Vinculo | undefined;
  /** Depois de criar um Vínculo na API: a linha muda na hora e os Vínculos são recarregados. */
  onCriado: (vinculo: Vinculo) => void;
  /** Depois de remover um Vínculo na API: idem. */
  onRemovido: (vinculo: Vinculo) => void;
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
  const atualizar = (vinculo: Vinculo, change: (atuais: Vinculo[]) => Vinculo[]) => {
    const key = queryKey(vinculo.escritorio_id);
    qc.setQueryData<Vinculo[]>(key, (atuais) => atuais && change(atuais));
    void qc.invalidateQueries({ queryKey: key });
    // O Vínculo do próprio admin também decide o seletor e o cartão da sidebar.
    if (vinculo.user_id === user?.user_id) void refreshOffices();
  };
  const onCriado = (vinculo: Vinculo) => atualizar(vinculo, (atuais) => [...atuais, vinculo]);
  const onRemovido = (vinculo: Vinculo) =>
    atualizar(vinculo, (atuais) => atuais.filter((v) => v.vinculo_id !== vinculo.vinculo_id));

  let status: VinculosStatus = 'pronto';
  if (escritorioId === null) status = 'sem-escritorio';
  else if (query.isError) status = 'erro'; // também quando só a recarga falhou: os dados antigos podem estar errados
  else if (query.isPending) status = 'carregando';

  const porUsuario = useMemo(
    () => new Map((status === 'pronto' ? query.data ?? [] : []).map((v) => [v.user_id, v])),
    [status, query.data],
  );
  const vinculoDe = useCallback((userId: string) => porUsuario.get(userId), [porUsuario]);

  return { status, error: query.error, vinculoDe, onCriado, onRemovido };
};
