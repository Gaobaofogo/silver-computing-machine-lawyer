import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useEntityList } from '../../hooks/useEntityList';
import { listLoadError } from '../../lib/api';
import { formatDate } from '../../lib/format';
import { Badge } from '../../ui/Badge';
import { DataTable, type DataTableColumn } from '../../ui/DataTable';
import { EmptyState } from '../../ui/EmptyState';
import { BuscaStatusBar } from './BuscaStatusBar';
import { isNaoLida, type PublicacaoItem } from './publicacaoData';
import { SituacaoBadge } from './SituacaoBadge';

interface PublicacoesListResponse {
  status: string;
  publicacoes: PublicacaoItem[];
  total: number;
}

// Nomes = chave na URL = parâmetro de GET /publicacoes.
const FILTERS = [] as const;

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

/** As Publicações pendentes do Escritório ativo; as que este usuário não abriu, em negrito. */
export const PublicacaoList: React.FC = () => {
  const navigate = useNavigate();
  const list = useEntityList({ endpoint: '/publicacoes', filters: FILTERS, selectRows: selectPublicacoes });

  return (
    <section className="p-6 space-y-4">
      <h1 className="text-2xl font-semibold text-primary">Publicações</h1>
      <BuscaStatusBar />
      <p className="text-sm text-muted">
        Confira também os sites dos tribunais. A busca não inclui o STF nem processos não cadastrados.
      </p>

      <DataTable
        ariaLabel="Publicações"
        columns={columns}
        rows={list.rows}
        rowKey={(p) => p.publicacao_id}
        onRowClick={(p) => navigate(`/publicacoes/${p.publicacao_id}`)}
        isEmphasized={isNaoLida}
        isLoading={list.isLoading}
        error={list.error ? listLoadError(list.error, 'publicações') : null}
        emptyState={<EmptyState title="Nenhuma publicação pendente." />}
        pagination={{ page: list.page, pageCount: list.pageCount, total: list.total, onPageChange: list.setPage }}
      />
    </section>
  );
};
