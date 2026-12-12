import type { BadgeTone } from '../../ui/Badge';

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

/** Tipo de Movimentação oferecido no modal e o StatusProcesso para onde ele leva o Processo. */
export interface TipoMovimento {
  tipo: string;
  statusNovo: string;
  /** Só advogado ou admin (ADR-0007). */
  somenteAdvogado?: boolean;
}

/**
 * Catálogo de Tipos por StatusProcesso atual (chaves como a API envia).
 * Precisa ficar coerente com a máquina de estados do GLOSSARY 6.2.2 e com
 * `TRANSITION_ALLOWED` em `apps/api/src/services/processo.py`.
 */
const TIPOS_POR_STATUS: Record<string, readonly TipoMovimento[]> = {
  Cadastrado: [
    { tipo: 'Primeira petição', statusNovo: 'Em Andamento' },
    { tipo: 'Ação judicial', statusNovo: 'Em Andamento' },
  ],
  // "Movimentações contínuas" (auto-transição) e as que concluem o Processo.
  'Em Andamento': [
    { tipo: 'Petição', statusNovo: 'Em Andamento' },
    { tipo: 'Despacho', statusNovo: 'Em Andamento' },
    { tipo: 'Audiência', statusNovo: 'Em Andamento' },
    { tipo: 'Sentença', statusNovo: 'Concluido' },
    { tipo: 'Acordo', statusNovo: 'Concluido' },
    { tipo: 'Trânsito em julgado', statusNovo: 'Concluido' },
  ],
  Concluido: [
    { tipo: 'Arquivamento administrativo', statusNovo: 'Arquivado', somenteAdvogado: true },
  ],
  Arquivado: [],
};

/** Tipos de Movimentação permitidos a partir de `status`, conforme o papel `podeArquivar`. */
export const tiposMovimento = (status: string, podeArquivar: boolean): TipoMovimento[] =>
  (TIPOS_POR_STATUS[status] ?? []).filter((t) => podeArquivar || !t.somenteAdvogado);
