import type { QueryClient } from '@tanstack/react-query';
import { apiFetch } from '../../lib/api';
import { pendentesKey } from './pendentes';

/** Linha de `GET /publicacoes`. */
export interface PublicacaoItem {
  publicacao_id: string;
  processo_id: string;
  numero_processo: string | null;
  data_disponibilizacao: string;
  tribunal: string | null;
  orgao: string | null;
  tipo: string | null;
  /** Começo do teor, com reticências quando ele continua. */
  trecho: string;
  /** Aberta por este usuário. */
  lida: boolean;
  tratada_em: string | null;
  cancelada_em: string | null;
  /** Já tinha mais de 30 dias quando chegou: veio tratada, sem autor. */
  historico: boolean;
}

/** `busca_historico` do Processo: a busca pelo número atual, ou `null` se nenhuma foi pedida. */
export type BuscaHistorico = 'aguardando' | 'concluida' | 'falhou' | null;

/** `GET /publicacoes/{id}`. */
export interface Publicacao extends Omit<PublicacaoItem, 'trecho' | 'lida'> {
  tipo_documento: string | null;
  classe: string | null;
  meio: string | null;
  link: string | null;
  /** Texto limpo pelo backend. É texto, nunca HTML. */
  texto: string;
  destinatarios: Array<{ nome: string | null; polo: string | null }>;
  advogados: Array<{ nome: string | null; numero: string | null; uf: string | null }>;
  /** Nome de quem marcou como tratada. */
  tratada_por: string | null;
  nota: string | null;
  motivo_cancelamento: string | null;
  /** A pendente que vem depois desta na ordem da lista. */
  proxima_pendente_id: string | null;
}

/** Só as pendentes contam como não lidas (glossário §6.2.4). */
export const isNaoLida = (p: PublicacaoItem): boolean => !p.lida && !p.tratada_em;

export const publicacaoKey = (id: string) => ['publicacao', id] as const;

/**
 * Abrir, tratar ou reabrir uma Publicação muda o que as outras telas mostram: aqui
 * ficam todas as chaves a atualizar (listas, contagem da sidebar e Dashboard), menos a
 * da própria Publicação. Toda ação que muda as contagens passa por aqui.
 */
export const invalidatePublicacoes = async (qc: QueryClient): Promise<void> => {
  await Promise.all([['entity-list', '/publicacoes'], pendentesKey, ['painel']].map(
    (queryKey) => qc.invalidateQueries({ queryKey }),
  ));
};

/** O Processo perdeu as Publicações que tinha: as já abertas saem também do cache. */
export const esquecePublicacoesRemovidas = (qc: QueryClient): Promise<void> => {
  qc.removeQueries({ queryKey: ['publicacao'] });
  return invalidatePublicacoes(qc);
};

/** Quantas Publicações o Processo tem, em qualquer situação. */
export const contarPublicacoesDoProcesso = async (processoId: string): Promise<number> => {
  const params = new URLSearchParams({ processo_id: processoId, situacao: 'todas', limit: '0' });
  return (await apiFetch<{ total: number }>(`/publicacoes?${params}`)).total;
};

/** Tratar em lote pode mudar qualquer Publicação já aberta, e a próxima pendente de cada uma. */
export const invalidatePublicacoesAbertas = (qc: QueryClient): Promise<void> =>
  qc.invalidateQueries({ queryKey: ['publicacao'] });
