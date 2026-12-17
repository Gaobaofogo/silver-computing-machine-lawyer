import React, { useEffect, useState } from 'react';
import { FormProvider, useForm } from 'react-hook-form';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Field, SelectField } from '../../fields';
import { useEntityList } from '../../hooks/useEntityList';
import { listLoadError } from '../../lib/api';
import { useReportDownload } from '../../hooks/useReportDownload';
import { formatBRL, formatDate } from '../../lib/format';
import type { ProcessoListItem, ProcessosListResponse } from '../../types/api';
import { NovoProcessoModal } from './NovoProcessoModal';
import { AREA_OPTIONS, RITO_OPTIONS, areaLabel, ritoLabel } from './processoOptions';
import { ClientePicker, ReclamadoPicker } from './PartyPickers';
import { processoStatusLabel, processoStatusTone } from './processoStatus';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { ClearFiltersButton } from '../../ui/ClearFiltersButton';
import { DataTable, type DataTableColumn } from '../../ui/DataTable';
import { EmptyState } from '../../ui/EmptyState';
import { useToast } from '../../ui/Toast';

const ENDPOINT = '/processos';
/** Filters kept in the URL; each name is also a `GET /processos` parameter. */
const FILTERS = ['id_cliente', 'id_reclamado', 'area', 'rito', 'data_autuacao_de', 'data_autuacao_ate'] as const;
type Filtros = Record<(typeof FILTERS)[number], string>;
const EMPTY_FILTERS = Object.fromEntries(FILTERS.map((name) => [name, ''])) as Filtros;

const REPORT_ENDPOINT = '/reports/processos';

/** PDF URL with the table's filters (no pagination: the PDF has every page). */
const reportPath = (filtros: Filtros) => {
  const params = new URLSearchParams();
  for (const name of FILTERS) if (filtros[name]) params.set(name, filtros[name]);
  const qs = params.toString();
  return qs ? `${REPORT_ENDPOINT}?${qs}` : REPORT_ENDPOINT;
};

/** Key of the shared download: the list's "Gerar PDF" or one row's "Exportar PDF". */
type DownloadKey = { source: 'list' } | { source: 'row'; processoId: string };
const LIST_DOWNLOAD: DownloadKey = { source: 'list' };

const INTERVALO_INVALIDO = 'A data "De" não pode ser posterior à data "Até".';

const selectProcessos = (body: ProcessosListResponse) => body.processos;

export const ProcessoList: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const list = useEntityList({ endpoint: ENDPOINT, filters: FILTERS, selectRows: selectProcessos });
  const { filters, setFilters } = list;
  const form = useForm<Filtros>({ defaultValues: filters });

  // URL → form (reload, back navigation, shared link).
  useEffect(() => form.reset(filters), [form, filters]);

  // Form → URL: every change applies immediately (and resets to page 1); only valid ranges reach the query.
  useEffect(() => {
    const subscription = form.watch((values, { name }) => {
      if (!name) return; // reset coming from the URL
      const next = values as Filtros;
      if (next.data_autuacao_de && next.data_autuacao_ate && next.data_autuacao_de > next.data_autuacao_ate) {
        form.setError('data_autuacao_ate', { type: 'intervalo', message: INTERVALO_INVALIDO });
        return;
      }
      form.clearErrors('data_autuacao_ate');
      setFilters(next);
    });
    return () => subscription.unsubscribe();
  }, [form, setFilters]);

  // "Limpar filtros": the form is reset here (with its De > Até error), not only by the
  // URL effect, since an invalid range never reaches the URL. The pickers keep their own
  // typed text, so a new key remounts them empty.
  const [pickersKey, setPickersKey] = useState(0);
  const clearAllFilters = () => {
    list.clearFilters({ replace: true });
    form.reset(EMPTY_FILTERS);
    setPickersKey((k) => k + 1);
  };

  // The "Novo Processo" modal lives in the URL (?novo=1) so /processos/novo keeps working.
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
    // The paginated list lives under ['entity-list', '/processos'] (useEntityList).
    queryClient.invalidateQueries({ queryKey: ['entity-list', ENDPOINT] });
    toast.success('Processo cadastrado com sucesso.');
  };

  // One PDF at a time on the page: the list's "Gerar PDF" or one row's "Exportar PDF".
  const { downloading, error: downloadError, download } = useReportDownload<DownloadKey>();
  // Source of the last download: a list error becomes a toast, a row error stays in the alert above the table.
  const [lastSource, setLastSource] = useState<DownloadKey['source'] | null>(null);
  const gerandoLista = downloading?.source === 'list';
  const isExporting = (processoId: string) => downloading?.source === 'row' && downloading.processoId === processoId;
  const rowError = lastSource === 'row' ? downloadError : null;
  // With the De > Até error the URL keeps the last valid range: the PDF would
  // come out with filters different from the ones on screen.
  const intervaloInvalido = form.formState.errors.data_autuacao_ate !== undefined;

  useEffect(() => {
    if (downloadError && lastSource === 'list') toast.error(downloadError);
  }, [downloadError, lastSource, toast]);

  const gerarPdf = () => {
    setLastSource('list');
    void download(LIST_DOWNLOAD, reportPath(filters), 'relatorio_processos.pdf', 'Erro ao gerar o relatório de processos.');
  };

  const handleExportPdf = (processoId: string) => {
    setLastSource('row');
    void download(
      { source: 'row', processoId }, `/reports/processo/${processoId}`, `processo_${processoId}.pdf`,
      'Erro ao gerar o relatório do processo.',
    );
  };

  const columns: DataTableColumn<ProcessoListItem>[] = [
    { header: 'Número CNJ', cell: (p) => p.numero_processo },
    { header: 'Cliente', cell: (p) => p.nome_cliente || '—' },
    { header: 'Reclamado', cell: (p) => p.nome_reclamado || '—' },
    { header: 'Área', cell: (p) => areaLabel(p.id_area) },
    { header: 'Rito', cell: (p) => ritoLabel(p.id_rito) },
    { header: 'Data de autuação', cell: (p) => formatDate(p.data_autua) },
    { header: 'Valor da causa', cell: (p) => formatBRL(p.valor_causa) ?? '—' },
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
          aria-busy={isExporting(p.processo_id)}
          disabled={downloading !== null}
          onClick={(e) => {
            // Keep the click from bubbling up to the row, which would navigate away.
            e.stopPropagation();
            handleExportPdf(p.processo_id);
          }}
        >
          {isExporting(p.processo_id) ? 'Gerando...' : 'Exportar PDF'}
        </Button>
      ),
    },
  ];

  return (
    <section className="p-6 space-y-4">
      <div>
        <h1 className="text-2xl font-semibold text-primary">Processos</h1>
      </div>

      <FormProvider {...form}>
        <form noValidate aria-label="Filtros" onSubmit={(e) => e.preventDefault()}
              className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <div className="col-span-2">
            <ClientePicker key={pickersKey} value={filters.id_cliente} onChange={(id) => setFilters({ id_cliente: id })} />
          </div>
          <div className="col-span-2">
            <ReclamadoPicker key={pickersKey} value={filters.id_reclamado} onChange={(id) => setFilters({ id_reclamado: id })} />
          </div>
          <SelectField name="area" id="processos-area" label="Área" options={AREA_OPTIONS} placeholder="Todas" />
          <SelectField name="rito" id="processos-rito" label="Rito" options={RITO_OPTIONS} placeholder="Todos" />
          <Field name="data_autuacao_de" id="processos-de" label="De" type="date" />
          <Field name="data_autuacao_ate" id="processos-ate" label="Até" type="date" />
          <div className="flex items-end">
            <ClearFiltersButton onClick={clearAllFilters} />
          </div>
        </form>
      </FormProvider>

      <div className="flex justify-end gap-2">
        <Button
          type="button"
          onClick={gerarPdf}
          disabled={downloading !== null || intervaloInvalido || list.isLoading || list.total === 0}
          aria-busy={gerandoLista}
        >
          {gerandoLista ? 'Gerando...' : 'Gerar PDF'}
        </Button>
        <Button type="button" variant="primary" onClick={() => setCreateOpen(true)}>Novo Processo</Button>
      </div>

      {rowError && <p role="alert" className="text-sm text-error">{rowError}</p>}

      <DataTable
        ariaLabel="Processos"
        columns={columns}
        rows={list.rows}
        rowKey={(p) => p.processo_id}
        onRowClick={(p) => navigate(`/processos/${p.processo_id}`)}
        isLoading={list.isLoading}
        error={list.error ? listLoadError(list.error, 'processos') : null}
        emptyState={<EmptyState title="Nenhum processo encontrado para os filtros informados." />}
        pagination={{ page: list.page, pageCount: list.pageCount, total: list.total, onPageChange: list.setPage }}
      />

      {isCreateOpen && (
        <NovoProcessoModal onCancel={() => setCreateOpen(false)} onSuccess={handleCreated} />
      )}
    </section>
  );
};
