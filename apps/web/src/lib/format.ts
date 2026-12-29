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

const emSaoPaulo = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo', hourCycle: 'h23',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
});

/** Dia, ano e hora do instante em São Paulo, qualquer que seja o fuso do navegador. */
const partesEmSaoPaulo = (instante: Date) => {
  const p = Object.fromEntries(emSaoPaulo.formatToParts(instante).map(({ type, value }) => [type, value]));
  return { diaMes: `${p.day}/${p.month}`, ano: p.year, hora: `${p.hour}:${p.minute}` };
};

/** Dia de um instante da API em São Paulo: "27/12", com o ano se não for o atual. Vazio vira "—". */
export function formatDiaMes(iso?: string | null): string {
  if (!iso) return '—';
  const { diaMes, ano } = partesEmSaoPaulo(new Date(iso));
  return ano === partesEmSaoPaulo(new Date()).ano ? diaMes : `${diaMes}/${ano}`;
}

/** Instante da API em São Paulo: "hoje às 05:06", "ontem às 05:06" ou "27/12 às 05:06". Vazio vira "—". */
export function formatMomento(iso?: string | null): string {
  if (!iso) return '—';
  const { diaMes, ano, hora } = partesEmSaoPaulo(new Date(iso));
  const haDias = (dias: number) => {
    const dia = partesEmSaoPaulo(new Date(Date.now() - dias * 86_400_000));
    return dia.diaMes === diaMes && dia.ano === ano;
  };
  const quando = haDias(0) ? 'hoje' : haDias(1) ? 'ontem' : formatDiaMes(iso);
  return `${quando} às ${hora}`;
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
