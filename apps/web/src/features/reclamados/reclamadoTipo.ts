import type { BadgeTone } from '../../ui/Badge';

/** Tipo do Reclamado (pf/pj, ADR-0001) → rótulo e tom do Badge. Mapeamento do domínio Reclamado. */
const TIPOS: Record<string, { label: string; tone: BadgeTone }> = {
  pf: { label: 'Pessoa Física', tone: 'info' },
  pj: { label: 'Pessoa Jurídica', tone: 'neutral' },
};

export const reclamadoTipoLabel = (tipo: string): string => TIPOS[tipo]?.label ?? tipo;
export const reclamadoTipoTone = (tipo: string): BadgeTone => TIPOS[tipo]?.tone ?? 'neutral';
