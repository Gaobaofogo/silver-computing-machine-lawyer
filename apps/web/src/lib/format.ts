import { maskCnpjLgpd, maskCpfLgpd } from './masks';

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

const DATA_HORA_SAO_PAULO = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short',
});

/** Data-hora da API como "28/12/2026 às 09:30", no fuso de São Paulo. Vazio e inválido como em `formatDate`. */
export function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return DATA_HORA_SAO_PAULO.format(parsed).replace(', ', ' às ');
}

/** Como `formatDateTime`, sem o ano se for o atual: "27/12 às 05:06". */
const semAnoAtual = (dataHora: string): string => {
  const anoAtual = formatDateTime(new Date().toISOString()).slice(5, 10);
  return dataHora.slice(5, 10) === anoAtual ? dataHora.slice(0, 5) + dataHora.slice(10) : dataHora;
};

/** Dia de uma data-hora da API em São Paulo: "27/12", com o ano se não for o atual. */
export const formatDiaMes = (iso?: string | null): string => semAnoAtual(formatDateTime(iso)).split(' às ')[0];

/** Data-hora da API em São Paulo: "hoje às 05:06", "ontem às 05:06", "amanhã às 05:06" ou "27/12 às 05:06". */
export function formatMomento(iso?: string | null): string {
  const dataHora = formatDateTime(iso);
  const [dia, hora] = dataHora.split(' às ');
  const diaHa = (dias: number) => formatDateTime(new Date(Date.now() - dias * 86_400_000).toISOString()).split(' às ')[0];
  if (dia === diaHa(0)) return `hoje às ${hora}`;
  if (dia === diaHa(1)) return `ontem às ${hora}`;
  if (dia === diaHa(-1)) return `amanhã às ${hora}`;
  return semAnoAtual(dataHora);
}

/**
 * Valor monetário da API ("15000.50") em reais (pt-BR). Ausente ou vazio vira
 * `null` (quem exibe decide o marcador); texto que não é número volta como veio.
 */
export function formatBRL(valor?: string | null): string | null {
  if (valor === undefined || valor === null || valor === '') return null;
  const numero = Number(valor);
  return Number.isFinite(numero)
    ? numero.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
    : valor;
}

/** Rótulo de um Cliente em seletores: nome e CPF mascarado (LGPD). */
export const clienteLabel = (c: { nome_completo: string; cpf?: string | null }) =>
  `${c.nome_completo} — ${maskCpfLgpd(c.cpf)}`;

/**
 * Rótulo de um Reclamado em seletores: nome (PF) ou razão social (PJ) e o
 * documento mascarado. Linhas legadas podem não ter nome nem razão social: o
 * rótulo nunca fica vazio.
 */
export const reclamadoLabel = (r: {
  tipo: 'pf' | 'pj'; nome?: string | null; razao?: string | null; cpf?: string | null; cnpj?: string | null;
}) =>
  r.tipo === 'pj' || (!r.nome && r.razao)
    ? `${r.razao || '(sem nome)'} — ${maskCnpjLgpd(r.cnpj)}`
    : `${r.nome || '(sem nome)'} — ${maskCpfLgpd(r.cpf)}`;

/** Papel do Vínculo para exibição. */
export const VINCULO_PAPEL_LABEL = { advogado: 'Advogado', assistente: 'Assistente' } as const;

/** Os papéis do Vínculo como opções de um select. */
export const VINCULO_PAPEL_OPTIONS = (['advogado', 'assistente'] as const)
  .map((value) => ({ value, label: VINCULO_PAPEL_LABEL[value] }));
