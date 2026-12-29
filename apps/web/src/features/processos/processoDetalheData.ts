import type { BuscaHistorico } from '../publicacoes/publicacaoData';

/** Processo como `GET /processos/{id}` devolve. */
export interface ProcessoDetalheData {
  processo_id: string;
  id_cliente: string;
  id_reclamado: string;
  numero_processo: string | null;
  data_autua: string | null;
  valor_causa: string | null;
  id_area: string;
  id_rito: string;
  status: string;
  observacao: string | null;
  /** Só leitura. */
  busca_historico: BuscaHistorico;
}

const digitos = (numero: string | null): string => (numero ?? '').replace(/\D/g, '');

/** Se é outro número; mudar só o formato não conta (o backend compara do mesmo jeito). */
export const trocouNumero = (antes: string | null, depois: string | null): boolean =>
  digitos(antes) !== digitos(depois);

/** Corpo de `PUT /processos/{id}`: o backend substitui o Processo inteiro. */
export type ProcessoPutBody = Omit<ProcessoDetalheData, 'processo_id' | 'busca_historico'>;

/** Corpo do PUT a partir do Processo atual, com as alterações aplicadas. */
export const putBody = (p: ProcessoDetalheData, changes: Partial<ProcessoPutBody> = {}): ProcessoPutBody => ({
  id_cliente: p.id_cliente,
  id_reclamado: p.id_reclamado,
  numero_processo: p.numero_processo,
  data_autua: p.data_autua,
  valor_causa: p.valor_causa,
  id_area: p.id_area,
  id_rito: p.id_rito,
  status: p.status,
  observacao: p.observacao,
  ...changes,
});
