/** Textos repetidos pelos blocos do Dashboard. */

/**
 * "processo" ou "processos", seguido do qualificador concordando no número
 * (`'ativo'` → "processos ativos"). Para quando o número aparece à parte.
 */
export const processosWord = (total: number, qualifier?: string): string => {
  const plural = total === 1 ? '' : 's';
  return qualifier ? `processo${plural} ${qualifier}${plural}` : `processo${plural}`;
};

/** Número e `processosWord`: "1 processo", "3 processos ativos". */
export const processosCount = (total: number, qualifier?: string): string =>
  `${total} ${processosWord(total, qualifier)}`;

/** O número CNJ do Processo ou, nulo ou em branco, "Sem número". */
export const numeroOuSemNumero = (numero: string | null): string => (numero?.trim() ? numero : 'Sem número');
