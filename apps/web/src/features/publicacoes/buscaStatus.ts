import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../../lib/api';

export interface OabDeAdvogado { nome: string; oab: string }

/** `GET /publicacoes/busca`: se a busca no DJEN está em dia para o Escritório ativo. */
export interface BuscaStatus {
  estado: 'em_dia' | 'buscando' | 'atrasada' | 'sem_oab' | 'desligada';
  /** A mais antiga das últimas buscas das OABs; null se alguma nunca foi buscada. */
  atualizado_em: string | null;
  /** Só em `atrasada`. */
  desde: string | null;
  /** Só em `atrasada`, e vazia quando são todas as OABs. */
  advogados_afetados: OabDeAdvogado[];
  oabs_invalidas: OabDeAdvogado[];
}

export const buscaStatusKey = ['publicacoes-busca'] as const;

/** Consulta pública do DJEN, para conferir à mão. */
export const DJEN_SITE = 'https://comunica.pje.jus.br/';

export const useBuscaStatus = () => useQuery({
  queryKey: buscaStatusKey,
  queryFn: async () => (await apiFetch<{ busca: BuscaStatus }>('/publicacoes/busca')).busca,
});
