import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { FormProvider, useForm } from 'react-hook-form';
import { Field, SelectField } from '../../fields';
import { useEntityList } from '../../hooks/useEntityList';
import { useReportDownload } from '../../hooks/useReportDownload';
import { listLoadError } from '../../lib/api';
import { formatDate } from '../../lib/format';
import {
  AREA_LABELS, RITO_LABELS, type Area, type ProcessoListItem, type ProcessosListResponse, type Rito,
} from '../../types/api';
import { processoStatusLabel, processoStatusTone } from '../processos/processoStatus';
import { Badge } from '../../ui/Badge';
import { DataTable, type DataTableColumn } from '../../ui/DataTable';
import { EmptyState } from '../../ui/EmptyState';
import { Button } from '../../ui/Button';
import { useToast } from '../../ui/Toast';
import { ClientePicker, ReclamadoPicker } from './PartyPickers';

const ENDPOINT = '/processos';
/** Filtros na URL; cada nome é também o parâmetro de `GET /processos`. */
const FILTERS = ['id_cliente', 'id_reclamado', 'area', 'rito', 'data_autuacao_de', 'data_autuacao_ate'] as const;
type Filtros = Record<(typeof FILTERS)[number], string>;

const AREA_OPTIONS = Object.entries(AREA_LABELS).map(([value, label]) => ({ value, label }));
const RITO_OPTIONS = Object.entries(RITO_LABELS).map(([value, label]) => ({ value, label }));

const REPORT_ENDPOINT = '/reports/processos';

/** URL do PDF com os mesmos filtros da tabela (sem paginação: o PDF traz todas as páginas). */
const reportPath = (filtros: Filtros) => {
  const params = new URLSearchParams();
  for (const name of FILTERS) if (filtros[name]) params.set(name, filtros[name]);
  const qs = params.toString();
  return qs ? `${REPORT_ENDPOINT}?${qs}` : REPORT_ENDPOINT;
};

const INTERVALO_INVALIDO = 'A data "De" não pode ser posterior à data "Até".';

const selectProcessos = (body: ProcessosListResponse) => body.processos;

const formatValor = (valor?: string | null) => {
  if (valor === undefined || valor === null || valor === '') return '—';
  const numero = Number(valor);
  return Number.isFinite(numero)
    ? numero.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
    : valor;
};

const columns: DataTableColumn<ProcessoListItem>[] = [
  { header: 'Número CNJ', cell: (p) => p.numero_processo },
  { header: 'Cliente', cell: (p) => p.nome_cliente || '—' },
  { header: 'Reclamado', cell: (p) => p.nome_reclamado || '—' },
  { header: 'Área', cell: (p) => AREA_LABELS[p.id_area as Area] ?? p.id_area },
  { header: 'Rito', cell: (p) => RITO_LABELS[p.id_rito as Rito] ?? p.id_rito },
  { header: 'Data de autuação', cell: (p) => formatDate(p.data_autua) },
  { header: 'Valor da causa', cell: (p) => formatValor(p.valor_causa) },
  {
    header: 'Status',
    cell: (p) => <Badge tone={processoStatusTone(p.status)}>{processoStatusLabel(p.status)}</Badge>,
  },
];

/**
 * Relatórios — Processos do Escritório filtrados por Cliente, Reclamado, Área,
 * Rito e período de autuação. Os filtros vivem na URL (recarregar e voltar restauram o resultado)
 * e cada mudança válida refaz a consulta.
 */
export const RelatoriosPage: React.FC = () => {
  const navigate = useNavigate();
  const list = useEntityList({ endpoint: ENDPOINT, filters: FILTERS, selectRows: selectProcessos });
  const { filters, setFilters } = list;
  const form = useForm<Filtros>({ defaultValues: filters });
  const toast = useToast();
  const report = useReportDownload();
  const gerando = report.downloading !== null;
  // Com o erro De > Até a URL guarda o último intervalo válido: o PDF sairia
  // com filtros diferentes dos que estão na tela.
  const intervaloInvalido = form.formState.errors.data_autuacao_ate !== undefined;

  useEffect(() => {
    if (report.error) toast.error(report.error);
  }, [report.error, toast]);

  const gerarPdf = () =>
    report.download('pdf', reportPath(filters), 'relatorio_processos.pdf', 'Erro ao gerar o relatório de processos.');

  // URL → formulário (recarregar, voltar, link compartilhado).
  useEffect(() => form.reset(filters), [form, filters]);

  // Formulário → URL: só intervalos válidos chegam à consulta.
  useEffect(() => {
    const subscription = form.watch((values, { name }) => {
      if (!name) return; // reset vindo da URL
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

  return (
    <section className="p-6 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-primary">Relatórios</h1>
        <Button
          type="button"
          onClick={gerarPdf}
          disabled={gerando || intervaloInvalido || list.isLoading || list.total === 0}
          aria-busy={gerando}
        >
          {gerando ? 'Gerando...' : 'Gerar PDF'}
        </Button>
      </div>

      <FormProvider {...form}>
        <form noValidate aria-label="Filtros" onSubmit={(e) => e.preventDefault()}
              className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <div className="col-span-2">
            <ClientePicker value={filters.id_cliente} onChange={(id) => setFilters({ id_cliente: id })} />
          </div>
          <div className="col-span-2">
            <ReclamadoPicker value={filters.id_reclamado} onChange={(id) => setFilters({ id_reclamado: id })} />
          </div>
          <SelectField name="area" id="relatorio-area" label="Área" options={AREA_OPTIONS} placeholder="Todas" />
          <SelectField name="rito" id="relatorio-rito" label="Rito" options={RITO_OPTIONS} placeholder="Todos" />
          <Field name="data_autuacao_de" id="relatorio-de" label="De" type="date" />
          <Field name="data_autuacao_ate" id="relatorio-ate" label="Até" type="date" />
        </form>
      </FormProvider>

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
    </section>
  );
};

export default RelatoriosPage;
