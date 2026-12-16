import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useEntityList } from '../../hooks/useEntityList';
import { listLoadError } from '../../lib/api';
import { formatDate } from '../../lib/format';
import type { Movimento } from '../../types/api';
import { DataTable, type DataTableColumn } from '../../ui/DataTable';
import { EmptyState } from '../../ui/EmptyState';
import { Input } from '../../ui/Input';
import { ListToolbar } from '../../ui/ListToolbar';

interface MovimentosListResponse {
  status: string;
  movimentos: Movimento[];
  total: number;
}

// Nomes = chave na URL = parâmetro de GET /movimentos. `processo_id` não tem
// campo no formulário, mas um link pode abrir a lista já filtrada por Processo.
const FILTERS = ['busca', 'tipo', 'data_de', 'data_ate', 'processo_id'] as const;
type FilterName = (typeof FILTERS)[number];

const FILTER_LABELS: Record<FilterName, string> = {
  busca: 'Busca',
  tipo: 'Tipo',
  data_de: 'De',
  data_ate: 'Até',
  processo_id: 'Processo',
};

const selectMovimentos = (body: MovimentosListResponse) => body.movimentos;

const columns: DataTableColumn<Movimento>[] = [
  { header: 'Data', cell: (m) => formatDate(m.data_movimento) },
  { header: 'Processo', cell: (m) => m.numero_processo ?? '—' },
  { header: 'Tipo', cell: (m) => m.tipo },
  { header: 'Descrição', cell: (m) => m.descricao || '—' },
];

export const MovimentacaoList: React.FC = () => {
  const navigate = useNavigate();
  const list = useEntityList({ endpoint: '/movimentos', filters: FILTERS, selectRows: selectMovimentos });
  const activeFilters = FILTERS.filter((name) => list.filters[name]).map((name) => {
    const value = list.filters[name];
    const shown = name === 'data_de' || name === 'data_ate' ? formatDate(value) : value;
    return {
      label: `${FILTER_LABELS[name]}: ${shown}`,
      onRemove: () => list.setFilters({ [name]: '' }, { replace: true }),
    };
  });

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-primary">Movimentações</h1>
        <p className="text-sm text-muted">Movimentações dos processos do escritório, das mais recentes às mais antigas.</p>
      </div>

      {/* Datas aplicam na hora (levando junto o texto pendente); texto espera a pausa. */}
      <form {...list.filterFormProps} className="space-y-4" aria-label="Filtros">
        <ListToolbar
          searchValue={list.filterInputs.busca}
          onSearchChange={(busca) => list.editFilters({ busca }, { debounce: true })}
          placeholder="Buscar por tipo, descrição ou número do processo..."
          ariaLabel="Buscar movimentações"
          activeFilters={activeFilters}
          onClearFilters={() => list.clearFilters({ replace: true })}
        />
        <div className="flex flex-wrap items-end gap-4">
          <Input id="mov-tipo" label="Tipo" placeholder="Ex.: Petição" value={list.filterInputs.tipo} onChange={(e) => list.editFilters({ tipo: e.target.value }, { debounce: true })} />
          <Input id="mov-data-de" label="Data de" type="date" value={list.filterInputs.data_de} onChange={(e) => list.editFilters({ data_de: e.target.value })} />
          <Input id="mov-data-ate" label="Data até" type="date" value={list.filterInputs.data_ate} onChange={(e) => list.editFilters({ data_ate: e.target.value })} />
        </div>
      </form>

      <DataTable
        ariaLabel="Movimentações"
        columns={columns}
        rows={list.rows}
        rowKey={(m) => m.movimento_id}
        onRowClick={(m) => navigate(`/processos/${m.processo_id}`)}
        isLoading={list.isLoading}
        error={list.error ? listLoadError(list.error, 'movimentações') : null}
        emptyState={<EmptyState title="Nenhuma movimentação encontrada." />}
        pagination={{ page: list.page, pageCount: list.pageCount, total: list.total, onPageChange: list.setPage }}
      />
    </section>
  );
};
