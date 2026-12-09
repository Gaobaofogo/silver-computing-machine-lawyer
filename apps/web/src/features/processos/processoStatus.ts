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
