import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../../lib/api';
import { useCurrentOffice } from '../../contexts/OfficeContext';

/** Resposta de `GET /painel`: os números do Dashboard do Escritório ativo. */
export interface Painel {
  totais: { processos: number; clientes: number; reclamados: number; movimentos: number };
  /** Sempre os quatro StatusProcesso, zero incluído. */
  por_status: Record<string, number>;
  /** Processos (todos os status) sem número CNJ. */
  sem_numero: number;
}

/** Uma requisição só, por Escritório ativo (o cache é limpo ao trocar de Escritório). */
export const usePainel = () => {
  const { currentOffice } = useCurrentOffice();
  return useQuery({
    queryKey: ['painel', currentOffice?.escritorio_id],
    queryFn: () => apiFetch<Painel>('/painel'),
    staleTime: 300000, // 5 min
  });
};

export const painelVazio = (painel: Painel): boolean =>
  Object.values(painel.totais).every((total) => total === 0);
