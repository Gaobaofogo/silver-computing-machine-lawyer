import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../../lib/api';

export interface OabDeAdvogado { nome: string; oab: string }

/** `GET /publicacoes/busca`: se a busca no DJEN está em dia no Escritório ativo. */
export interface BuscaStatus {
  /** De quem são as OABs de todos os campos: só as de quem consulta (advogado) ou as do Escritório (assistente). */
  visao: 'propria' | 'escritorio';
  estado: 'em_dia' | 'buscando' | 'atrasada' | 'sem_oab' | 'desligada';
  /** A mais antiga das últimas buscas das OABs; null se alguma nunca foi buscada. */
  atualizado_em: string | null;
  /** Só em `atrasada`. */
  desde: string | null;
  /** Só em `atrasada`, e vazia quando são todas as OABs. */
  advogados_afetados: OabDeAdvogado[];
  oabs_invalidas: OabDeAdvogado[];
  /** Alguma busca espera a vez ou está rodando, em qualquer `estado`. */
  busca_em_curso: boolean;
  /** A última busca de alguma OAB falhou e espera a nova tentativa. */
  falhou: boolean;
  /** Quando "Buscar agora" volta a ser aceito desta pessoa; null se já é, ou para o assistente. */
  buscar_agora_em: string | null;
  /** "HH:MM", de quem consulta; null para o assistente, que não vê a hora de ninguém. */
  hora_busca: string | null;
  /** A próxima busca diária; null também com a busca desligada ou sem OAB válida. */
  proxima_busca_em: string | null;
  /** Igual a `proxima_busca_em` enquanto a próxima for a busca extra, feita uma vez depois de mudar a hora. */
  busca_extra_em: string | null;
}

export const buscaStatusKey = ['publicacoes-busca'] as const;

/** Consulta pública do DJEN, para conferir à mão. */
export const DJEN_SITE = 'https://comunica.pje.jus.br/';

const INTERVALO_DE_CONSULTA_MS = 5_000;

/** Com `acompanhar`, consulta de novo a cada 5 segundos enquanto há busca em curso, e só então. */
export const useBuscaStatus = ({ acompanhar = false } = {}) => useQuery({
  queryKey: buscaStatusKey,
  refetchInterval: ({ state }) =>
    (acompanhar && state.data?.busca_em_curso ? INTERVALO_DE_CONSULTA_MS : false),
  queryFn: async () => (await apiFetch<{ busca: BuscaStatus }>('/publicacoes/busca')).busca,
});
