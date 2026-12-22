import type { BadgeTone } from '../../ui/Badge';
import { StatusProcesso } from '../../types/api';

/**
 * StatusProcesso (GLOSSARY 6.2.2) → tom e rótulo do Badge. Único mapeamento do
 * domínio Processo: lista, detalhe e movimentações usam estas funções.
 */
const STATUS: Record<string, { tone: BadgeTone; label: string }> = {
  Cadastrado: { tone: 'info', label: 'Cadastrado' },
  'Em Andamento': { tone: 'warning', label: 'Em Andamento' },
  Concluido: { tone: 'success', label: 'Concluído' },
  Arquivado: { tone: 'neutral', label: 'Arquivado' },
};

export const processoStatusTone = (status: string): BadgeTone => STATUS[status]?.tone ?? 'neutral';

export const processoStatusLabel = (status: string): string => STATUS[status]?.label ?? status;

/** Valor do filtro `status` para os Processos ativos (Cadastrado ou Em Andamento; glossário). */
export const STATUS_FILTER_ATIVOS = 'ativos';

/** Opções do filtro Status da lista (fora "Todos"): Ativos e cada StatusProcesso. */
export const STATUS_FILTER_OPTIONS = [
  { value: STATUS_FILTER_ATIVOS, label: 'Ativos' },
  ...Object.values(StatusProcesso).map((status) => ({ value: status, label: processoStatusLabel(status) })),
];

/** Só advogado ou admin arquiva (e exclui) um Processo (ADR-0007). */
export const podeArquivarProcesso = (role: string | undefined): boolean =>
  role === 'advogado' || role === 'admin';

/** Tipo de Movimentação oferecido no modal e o StatusProcesso para onde ele leva o Processo. */
export interface TipoMovimento {
  tipo: string;
  statusNovo: StatusProcesso;
  /** Só advogado ou admin (ADR-0007). */
  somenteAdvogado?: boolean;
}

/**
 * Catálogo de Tipos por StatusProcesso atual.
 * Precisa ficar coerente com a máquina de estados do GLOSSARY 6.2.2 e com
 * `TRANSITION_ALLOWED` em `apps/api/src/services/processo.py`.
 */
const TIPOS_POR_STATUS: Record<StatusProcesso, readonly TipoMovimento[]> = {
  [StatusProcesso.Cadastrado]: [
    { tipo: 'Primeira petição', statusNovo: StatusProcesso.EmAndamento },
    { tipo: 'Ação judicial', statusNovo: StatusProcesso.EmAndamento },
  ],
  // "Movimentações contínuas" (auto-transição) e as que concluem o Processo.
  [StatusProcesso.EmAndamento]: [
    { tipo: 'Petição', statusNovo: StatusProcesso.EmAndamento },
    { tipo: 'Despacho', statusNovo: StatusProcesso.EmAndamento },
    { tipo: 'Audiência', statusNovo: StatusProcesso.EmAndamento },
    { tipo: 'Sentença', statusNovo: StatusProcesso.Concluido },
    { tipo: 'Acordo', statusNovo: StatusProcesso.Concluido },
    { tipo: 'Trânsito em julgado', statusNovo: StatusProcesso.Concluido },
  ],
  [StatusProcesso.Concluido]: [
    { tipo: 'Arquivamento administrativo', statusNovo: StatusProcesso.Arquivado, somenteAdvogado: true },
  ],
  [StatusProcesso.Arquivado]: [],
};

const STATUS_PROCESSO: readonly string[] = Object.values(StatusProcesso);

/** Estreita o status como a API envia (`string`) para o enum, ou null se desconhecido. */
export const asStatusProcesso = (status: string): StatusProcesso | null =>
  STATUS_PROCESSO.includes(status) ? (status as StatusProcesso) : null;

/** Tipos de Movimentação permitidos a partir de `status`, conforme o papel `podeArquivar`. */
export const tiposMovimento = (status: string, podeArquivar: boolean): TipoMovimento[] => {
  const atual = asStatusProcesso(status);
  return atual ? TIPOS_POR_STATUS[atual].filter((t) => podeArquivar || !t.somenteAdvogado) : [];
};

/**
 * Por que não há Tipo a oferecer a partir de `status` (mensagem ao usuário),
 * ou null quando há opções.
 */
export const motivoSemTipo = (status: string, podeArquivar: boolean): string | null => {
  if (tiposMovimento(status, podeArquivar).length > 0) return null;
  const atual = asStatusProcesso(status);
  if (atual === StatusProcesso.Arquivado) return 'Processo arquivado não aceita novos movimentos.';
  if (atual && tiposMovimento(atual, true).length > 0) return 'Somente advogado ou admin pode arquivar o processo.';
  return 'Não há movimentos disponíveis para o status atual.';
};
