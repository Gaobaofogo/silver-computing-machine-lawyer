const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Data da API para exibição (pt-BR, dd/mm/aaaa).
 *
 * Data sem hora (`2026-03-01`) é montada pelos dígitos, sem passar por `Date`,
 * para o fuso não deslocar o dia. Data-hora (`2026-11-20T15:30:00Z`) mostra o
 * dia no fuso local. Vazio vira "—"; texto que não é data volta como veio.
 */
export function formatDate(iso?: string | null): string {
  if (!iso) return '—';
  const dateOnly = DATE_ONLY.exec(iso);
  if (dateOnly) {
    const [, y, m, d] = dateOnly;
    return `${d}/${m}/${y}`;
  }
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? iso : parsed.toLocaleDateString('pt-BR');
}
