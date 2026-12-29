import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useEntityList } from '../../hooks/useEntityList';
import { apiFetch, listLoadError } from '../../lib/api';
import { formatDate } from '../../lib/format';
import type { MeResponse } from '../../types/api';
import { Badge } from '../../ui/Badge';
import { DataTable, type DataTableColumn } from '../../ui/DataTable';
import { EmptyState } from '../../ui/EmptyState';
import { BuscaStatusBar } from './BuscaStatusBar';
import { PublicacaoFiltros } from './PublicacaoFiltros';
import { erroDoPeriodo, FILTERS, filtrosAtivos } from './filtrosDaLista';
import { isNaoLida, type PublicacaoItem } from './publicacaoData';
import { SituacaoBadge } from './SituacaoBadge';
import { TratarEmLote } from './TratarEmLote';
import { useSelecao } from './useSelecao';

interface PublicacoesListResponse {
  status: string;
  publicacoes: PublicacaoItem[];
  total: number;
}

const selectPublicacoes = (body: PublicacoesListResponse) => body.publicacoes;

const columns: DataTableColumn<PublicacaoItem>[] = [
  { header: 'Data', cell: (p) => formatDate(p.data_disponibilizacao) },
  { header: 'Tipo', cell: (p) => p.tipo || '—' },
  { header: 'Processo', cell: (p) => p.numero_processo || '—', className: 'whitespace-nowrap' },
  {
    header: 'Tribunal e órgão',
    cell: (p) => [p.tribunal, p.orgao].filter(Boolean).join(' · ') || '—',
  },
  { header: 'Trecho', cell: (p) => p.trecho || '—', className: 'max-w-md' },
  {
    header: 'Situação',
    cell: (p) => (
      <div className="flex flex-wrap gap-1">
        {isNaoLida(p) && <Badge tone="info">Não lida</Badge>}
        <SituacaoBadge publicacao={p} />
      </div>
    ),
  },
];

const rotuloDaCaixa = (p: PublicacaoItem) =>
  `Selecionar ${[p.tipo || 'publicação', p.numero_processo, formatDate(p.data_disponibilizacao)].filter(Boolean).join(', ')}`;

/** Por que a lista está vazia. Sem OAB válida, "Minhas" nunca traz nada, e a pessoa precisa saber. */
const ListaVazia: React.FC<{ filtrada: boolean; minhas: boolean }> = ({ filtrada, minhas }) => {
  // Pergunta na hora: um admin pode ter cadastrado a OAB depois do login.
  const { data: me } = useQuery({
    queryKey: ['me'], queryFn: () => apiFetch<MeResponse>('/me'), enabled: minhas,
  });
  if (minhas && me?.tem_oab_valida === false) {
    return (
      <EmptyState
        title="Você não tem uma OAB válida cadastrada."
        description="“Minhas” mostra as publicações que citam a sua OAB. Peça a um administrador para cadastrá-la."
      />
    );
  }
  return (
    <EmptyState title={filtrada ? 'Nenhuma publicação encontrada para os filtros informados.' : 'Nenhuma publicação pendente.'} />
  );
};

/** As Publicações do Escritório ativo, sem filtro só as pendentes; as que este usuário não abriu, em negrito. */
export const PublicacaoList: React.FC = () => {
  const navigate = useNavigate();
  const list = useEntityList({ endpoint: '/publicacoes', filters: FILTERS, selectRows: selectPublicacoes });

  const selecao = useSelecao(list);

  const erro = erroDoPeriodo(list.filters)
    ?? (list.error ? listLoadError(list.error, 'publicações') : null);

  return (
    <section className="p-6 space-y-4">
      <h1 className="text-2xl font-semibold text-primary">Publicações</h1>
      <BuscaStatusBar />
      <p className="text-sm text-muted">
        Confira também os sites dos tribunais. A busca não inclui o STF nem processos não cadastrados.
      </p>

      <PublicacaoFiltros list={list} />

      {selecao.disponivel && !erro && <TratarEmLote list={list} selecao={selecao} />}

      <DataTable
        ariaLabel="Publicações"
        columns={columns}
        rows={list.rows}
        rowKey={(p) => p.publicacao_id}
        onRowClick={(p) => navigate(`/publicacoes/${p.publicacao_id}`)}
        isEmphasized={isNaoLida}
        isLoading={list.isLoading}
        error={erro}
        emptyState={(
          <ListaVazia filtrada={filtrosAtivos(list.filters).length > 0} minhas={list.filters.minhas === 'true'} />
        )}
        pagination={{ page: list.page, pageCount: list.pageCount, total: list.total, onPageChange: list.setPage }}
        selection={selecao.disponivel ? {
          selected: selecao.marcadas, onChange: selecao.marcar, rowLabel: rotuloDaCaixa, disabled: list.isStale,
        } : undefined}
      />
    </section>
  );
};
