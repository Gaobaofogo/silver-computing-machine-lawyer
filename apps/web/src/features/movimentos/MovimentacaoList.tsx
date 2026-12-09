import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useEntityList } from '../../hooks/useEntityList';
import { apiErrorMessage } from '../../lib/api';
import type { Movimento } from '../../types/api';
import { ExportButtons } from '../../ui/ExportButtons';
import { Button } from '../../ui/Button';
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
type Filtros = Record<FilterName, string>;

const FILTER_LABELS: Record<FilterName, string> = {
  busca: 'Busca',
  tipo: 'Tipo',
  data_de: 'De',
  data_ate: 'Até',
  processo_id: 'Processo',
};

const selectMovimentos = (body: MovimentosListResponse) => body.movimentos;

/** `2026-11-20` → `20/11/2026` (sem passar por Date, evita deslocar o dia pelo fuso). */
const formatDate = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split('-');
  return d && m && y ? `${d}/${m}/${y}` : iso;
};

const EXPORT_COLUMNS = ['data_movimento', 'numero_processo', 'tipo', 'descricao'];
const toExportRow = (m: Movimento) => ({
  data_movimento: formatDate(m.data_movimento),
  numero_processo: m.numero_processo ?? '',
  tipo: m.tipo,
  descricao: m.descricao ?? '',
});

const columns: DataTableColumn<Movimento>[] = [
  { header: 'Data', cell: (m) => formatDate(m.data_movimento) },
  { header: 'Processo', cell: (m) => m.numero_processo ?? '—' },
  { header: 'Tipo', cell: (m) => m.tipo },
  { header: 'Descrição', cell: (m) => m.descricao || '—' },
];

export const MovimentacaoList: React.FC = () => {
  const navigate = useNavigate();
  const list = useEntityList({ endpoint: '/movimentos', filters: FILTERS, selectRows: selectMovimentos });
  // O formulário edita uma cópia dos filtros da URL; "Filtrar" os aplica (e volta à página 1).
  const [form, setForm] = useState<Filtros>(list.filters);
  useEffect(() => setForm(list.filters), [list.filters]);

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    list.setFilters(form);
  };

  const activeFilters = FILTERS.filter((name) => list.filters[name]).map((name) => {
    const value = list.filters[name];
    const shown = name === 'data_de' || name === 'data_ate' ? formatDate(value) : value;
    return {
      label: `${FILTER_LABELS[name]}: ${shown}`,
      onRemove: () => list.setFilters({ [name]: '' }),
    };
  });

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-primary">Movimentações</h1>
        <p className="text-sm text-muted">Movimentações dos processos do escritório, das mais recentes às mais antigas.</p>
      </div>

      <form onSubmit={submit} className="space-y-4" aria-label="Filtros">
        <ListToolbar
          searchValue={form.busca}
          onSearchChange={(busca) => setForm({ ...form, busca })}
          placeholder="Buscar por tipo, descrição ou número do processo..."
          ariaLabel="Buscar movimentações"
          activeFilters={activeFilters}
          onClearFilters={list.clearFilters}
        />
        <div className="flex flex-wrap items-end gap-4">
          <Input id="mov-tipo" label="Tipo" placeholder="Ex.: Petição" value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value })} />
          <Input id="mov-data-de" label="Data de" type="date" value={form.data_de} onChange={(e) => setForm({ ...form, data_de: e.target.value })} />
          <Input id="mov-data-ate" label="Data até" type="date" value={form.data_ate} onChange={(e) => setForm({ ...form, data_ate: e.target.value })} />
          <Button type="submit" variant="primary">Filtrar</Button>
        </div>
      </form>

      <div className="flex justify-end">
        <ExportButtons
          title="Movimentações"
          fileSlug="movimentacoes"
          loadRows={async () => (await list.fetchAll()).map(toExportRow)}
          columns={EXPORT_COLUMNS}
          disabled={list.isLoading || list.total === 0}
        />
      </div>

      <DataTable
        ariaLabel="Movimentações"
        columns={columns}
        rows={list.rows}
        rowKey={(m) => m.movimento_id}
        onRowClick={(m) => navigate(`/processos/${m.processo_id}`)}
        isLoading={list.isLoading}
        error={list.error ? apiErrorMessage(list.error, 'Erro ao carregar movimentações') : null}
        emptyState={<EmptyState title="Nenhuma movimentação encontrada." />}
        pagination={{ page: list.page, pageCount: list.pageCount, total: list.total, onPageChange: list.setPage }}
      />
    </section>
  );
};
