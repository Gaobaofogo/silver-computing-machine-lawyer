import type { BadgeTone } from '../../ui/Badge';

/** StatusCliente (GLOSSARY) → tom do Badge. Mapeamento do domínio Cliente. */
const TONES: Record<string, BadgeTone> = {
  Ativo: 'success',
  Inativo: 'neutral',
  Bloqueado: 'danger',
};

export const clienteStatusTone = (status: string): BadgeTone => TONES[status] ?? 'neutral';
