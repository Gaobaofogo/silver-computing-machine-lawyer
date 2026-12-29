import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../../lib/api';
import { useCurrentOffice } from '../../contexts/OfficeContext';

/** Resposta de `GET /painel`: os números do Dashboard do Escritório ativo. */
export interface Painel {
  totais: { processos: number; clientes: number; reclamados: number; movimentos: number };
  /** Sempre os quatro StatusProcesso, zero incluído. */
  por_status: Record<string, number>;
  /** Publicações Pendentes do Escritório e, delas, as que este usuário não abriu. */
  publicacoes: { pendentes: number; nao_lidas: number };
  /** Processos (todos os status) sem número CNJ. */
  sem_numero: number;
  /** Processos parados: ativos com referência há `dias` dias ou mais. */
  parados: {
    dias: number;
    /** Todos os parados; `processos` traz no máximo 10, os mais parados primeiro. */
    total: number;
    processos: ProcessoParado[];
  };
  /** No máximo 10, `data_movimento` e depois `created_at` decrescentes. */
  ultimas_movimentacoes: MovimentacaoRecente[];
  /** Soma de `valor_causa` dos Processos ativos, string decimal ("0.00"). Ausente para assistente. */
  valor_ativo?: string;
  /** Processos ativos por Área: sempre as cinco, na ordem do enum, zero incluído. */
  por_area: { area: string; total: number }[];
  /** Processos por mês de data de autuação: 12 meses ("AAAA-MM"), do mais antigo ao atual, zero incluído. */
  novos_por_mes: { mes: string; total: number }[];
}

export interface MovimentacaoRecente {
  movimento_id: string;
  processo_id: string;
  numero_processo: string | null;
  data_movimento: string;
  tipo: string;
  /** StatusProcesso antes e depois; null quando a Movimentação não mudou o status. */
  status_anterior: string | null;
  status_novo: string | null;
}

export interface ProcessoParado {
  processo_id: string;
  numero_processo: string | null;
  status: string;
  nome_cliente: string;
  nome_reclamado: string;
  /** Última `data_movimento`; null quando nunca teve Movimentação. */
  ultima_movimentacao: string | null;
  /** `ultima_movimentacao` ou, sem ela, a data de cadastro. */
  referencia: string;
  dias_parado: number;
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
