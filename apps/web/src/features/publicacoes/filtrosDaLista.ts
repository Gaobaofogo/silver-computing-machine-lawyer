import type { EntityListFilters } from '../../hooks/useEntityList';
import { formatDate } from '../../lib/format';

/** Filtros da lista. Nomes = chave na URL = parâmetro de GET /publicacoes. `processo_id` só chega por link. */
export const FILTERS = [
  'busca', 'situacao', 'nao_lidas', 'minhas', 'tipo', 'tribunal', 'data_de', 'data_ate', 'processo_id',
] as const;
export type FilterName = (typeof FILTERS)[number];
type Filtros = EntityListFilters<FilterName>;

/** Sem `situacao` a API responde com as pendentes: por isso essa opção não vai para o endereço. */
export const SITUACAO_OPTIONS = [
  { value: '', label: 'Pendentes' },
  { value: 'tratadas', label: 'Tratadas' },
  { value: 'canceladas', label: 'Canceladas' },
  { value: 'todas', label: 'Todas' },
];

/** Tipos do glossário §6.2.4. */
export const TIPOS = [
  'Intimação', 'Citação', 'Edital', 'Pauta de julgamento', 'Lista de distribuição', 'Ata de sessão',
];

/** Valores que um link pode trazer e que não mudam a lista. */
const PADRAO: Partial<Filtros> = { situacao: 'pendentes', nao_lidas: 'false', minhas: 'false' };

const LABELS: Record<FilterName, (valor: string) => string> = {
  busca: (v) => `Busca: ${v}`,
  situacao: (v) => `Situação: ${SITUACAO_OPTIONS.find((o) => o.value === v)?.label ?? v}`,
  nao_lidas: () => 'Não lidas',
  minhas: () => 'Minhas',
  tipo: (v) => `Tipo: ${v}`,
  tribunal: (v) => `Tribunal: ${v}`,
  data_de: (v) => `De: ${formatDate(v)}`,
  data_ate: (v) => `Até: ${formatDate(v)}`,
  processo_id: () => 'Processo selecionado',
};

/** Os filtros que estreitam a lista agora, com o texto do chip de cada um. */
export const filtrosAtivos = (filtros: Filtros): Array<{ name: FilterName; label: string }> =>
  FILTERS.filter((name) => filtros[name] && filtros[name] !== PADRAO[name])
    .map((name) => ({ name, label: LABELS[name](filtros[name]) }));

/** Mensagem do período invertido, que a API recusa; `null` se está em ordem. */
export const erroDoPeriodo = ({ data_de, data_ate }: Filtros): string | null =>
  data_de && data_ate && data_de > data_ate ? 'A data "De" não pode ser posterior à data "Até".' : null;
