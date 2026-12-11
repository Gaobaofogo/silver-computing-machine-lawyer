import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { controlClass } from '../../fields';
import { useEntityList } from '../../hooks/useEntityList';
import { apiDownload, apiErrorMessage, listLoadError } from '../../lib/api';
import { Area, Rito } from '../../types/api';
import { ExportButtons } from '../../ui/ExportButtons';
import { NovoProcessoModal } from './NovoProcessoModal';
import { processoStatusLabel, processoStatusTone } from './processoStatus';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { DataTable, type DataTableColumn } from '../../ui/DataTable';
import { EmptyState } from '../../ui/EmptyState';
import { useToast } from '../../ui/Toast';

export interface ProcessoListItem {
  processo_id: string;
  id_cliente?: string | null;
  id_reclamado?: string | null;
  numero_processo: string;
  data_autua?: string | null;
  valor_causa?: string | null;
  id_area: string;
  id_rito: string;
  status: string;
}

export interface ProcessosListResponse { status: string; processos: ProcessoListItem[]; total: number }

const ENDPOINT = '/processos';
const FILTERS = ['area', 'rito', 'data_autuacao_de', 'data_autuacao_ate', 'cliente', 'reclamado'] as const;
type Filtros = Record<(typeof FILTERS)[number], string>;

const selectProcessos = (body: ProcessosListResponse) => body.processos;

const EXPORT_COLUMNS = ['numero_processo', 'id_area', 'id_rito', 'data_autuacao', 'valor_causa', 'status'];
const toExportRow = (p: ProcessoListItem) => ({
  numero_processo: p.numero_processo,
  id_area: p.id_area,
  id_rito: p.id_rito,
  data_autuacao: p.data_autua ?? '',
  valor_causa: p.valor_causa ?? '',
  status: p.status,
});

const labelClass = 'text-xs font-semibold text-secondary flex flex-col';

export const ProcessoList: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const list = useEntityList({ endpoint: ENDPOINT, filters: FILTERS, selectRows: selectProcessos });
  // O formulário edita uma cópia dos filtros da URL; "Filtrar" os aplica (e volta à página 1).
  const [form, setForm] = useState<Filtros>(list.filters);
  useEffect(() => setForm(list.filters), [list.filters]);

  // O modal "Novo Processo" vive na URL (?novo=1) para que /processos/novo continue funcionando.
  const [searchParams, setSearchParams] = useSearchParams();
  const isCreateOpen = searchParams.get('novo') === '1';
  const setCreateOpen = (open: boolean) =>
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (open) next.set('novo', '1');
      else next.delete('novo');
      return next;
    }, { replace: true });

  const handleCreated = () => {
    setCreateOpen(false);
    // A lista paginada vive sob ['entity-list', '/processos'] (useEntityList).
    queryClient.invalidateQueries({ queryKey: ['entity-list', ENDPOINT] });
    toast.success('Processo cadastrado com sucesso.');
  };

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    list.setFilters(form);
  };

  // Processo cujo relatório está sendo gerado agora; um por vez.
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const handleExportPdf = async (processoId: string) => {
    setDownloadError(null);
    setDownloadingId(processoId);
    try {
      await apiDownload(`/reports/processo/${processoId}`, `processo_${processoId}.pdf`);
    } catch (err) {
      setDownloadError(apiErrorMessage(err, 'Erro ao gerar o relatório do processo'));
    } finally {
      setDownloadingId(null);
    }
  };

  const columns: DataTableColumn<ProcessoListItem>[] = [
    { header: 'Número CNJ', cell: (p) => p.numero_processo },
    { header: 'Área', cell: (p) => p.id_area },
    { header: 'Rito', cell: (p) => p.id_rito },
    { header: 'Data autuação', cell: (p) => p.data_autua ?? '—' },
    { header: 'Valor', cell: (p) => p.valor_causa ?? '—' },
    {
      header: 'Status',
      cell: (p) => <Badge tone={processoStatusTone(p.status)} data-testid="status-badge">{processoStatusLabel(p.status)}</Badge>,
    },
    {
      key: 'acoes',
      header: <span className="sr-only">Ações</span>,
      cell: (p) => (
        <Button
          type="button"
          variant="outline"
          aria-label={`Exportar PDF do processo ${p.numero_processo}`}
          aria-busy={downloadingId === p.processo_id}
          disabled={downloadingId !== null}
          onClick={(e) => {
            // Keep the click from bubbling up to the row, which would navigate away.
            e.stopPropagation();
            void handleExportPdf(p.processo_id);
          }}
        >
          {downloadingId === p.processo_id ? 'Gerando...' : 'Exportar PDF'}
        </Button>
      ),
    },
  ];

  return (
    <section className="p-6 space-y-4">
      <h1 className="text-2xl font-semibold text-primary">Processos</h1>

      <form onSubmit={submit} className="flex flex-wrap items-end gap-3" aria-label="Filtros">
        <label className={labelClass}>Área
          <select aria-label="Área" value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value })} className={controlClass}>
            <option value="">Todas</option>
            {Object.values(Area).map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </label>

        <label className={labelClass}>Rito
          <select aria-label="Rito" value={form.rito} onChange={(e) => setForm({ ...form, rito: e.target.value })} className={controlClass}>
            <option value="">Todas</option>
            {Object.values(Rito).map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </label>

        <label className={labelClass}>De
          <input aria-label="Data autuação de" type="date" value={form.data_autuacao_de}
                 onChange={(e) => setForm({ ...form, data_autuacao_de: e.target.value })} className={controlClass} />
        </label>

        <label className={labelClass}>Até
          <input aria-label="Data autuação até" type="date" value={form.data_autuacao_ate}
                 onChange={(e) => setForm({ ...form, data_autuacao_ate: e.target.value })} className={controlClass} />
        </label>

        <label className={labelClass}>Cliente
          <input aria-label="Cliente" type="text" value={form.cliente}
                 onChange={(e) => setForm({ ...form, cliente: e.target.value })} className={controlClass} />
        </label>

        <label className={labelClass}>Reclamado
          <input aria-label="Reclamado" type="text" value={form.reclamado}
                 onChange={(e) => setForm({ ...form, reclamado: e.target.value })} className={controlClass} />
        </label>

        <Button type="submit" variant="primary">Filtrar</Button>
      </form>

      <div className="flex justify-end gap-2">
        <Button type="button" variant="primary" onClick={() => setCreateOpen(true)}>Novo Processo</Button>
        <ExportButtons
          title="Processos"
          fileSlug="processos"
          loadRows={async () => (await list.fetchAll()).map(toExportRow)}
          columns={EXPORT_COLUMNS}
          disabled={list.isLoading || list.total === 0}
          showPdf={false}
        />
      </div>

      {downloadError && <p role="alert" className="text-sm text-error">{downloadError}</p>}

      <DataTable
        ariaLabel="Processos"
        columns={columns}
        rows={list.rows}
        rowKey={(p) => p.processo_id}
        onRowClick={(p) => navigate(`/processos/${p.processo_id}`)}
        isLoading={list.isLoading}
        error={list.error ? listLoadError(list.error, 'processos') : null}
        emptyState={<EmptyState title="Nenhum processo encontrado." />}
        pagination={{ page: list.page, pageCount: list.pageCount, total: list.total, onPageChange: list.setPage }}
      />

      {isCreateOpen && (
        <NovoProcessoModal onCancel={() => setCreateOpen(false)} onSuccess={handleCreated} />
      )}
    </section>
  );
};
