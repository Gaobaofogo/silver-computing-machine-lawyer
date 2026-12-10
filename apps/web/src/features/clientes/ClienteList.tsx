import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useEntityList } from '../../hooks/useEntityList';
import { apiDownload, apiErrorMessage, listLoadError } from '../../lib/api';
import { Area } from '../../types/api';
import { clienteStatusTone } from './clienteStatus';
import { ContratoPorClienteDialog } from './ContratoPorClienteDialog';
import { ProcessosPorClienteDialog } from './ProcessosPorClienteDialog';
import { ExportButtons } from '../../ui/ExportButtons';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { DataTable, type DataTableColumn } from '../../ui/DataTable';
import { EmptyState } from '../../ui/EmptyState';
import { Input } from '../../ui/Input';
import { controlClass } from '../../fields';

interface ClienteListItem {
  cliente_id: string;
  nome_completo: string;
  cpf: string;
  estado_civil: string;
  status: string;
  area?: string;
}

interface ClientesListResponse {
  status: string;
  clientes: ClienteListItem[];
  total: number;
}

const FILTERS = ['nome_completo', 'cpf', 'estado_civil', 'status', 'area'] as const;
type Filtros = Record<(typeof FILTERS)[number], string>;

const selectClientes = (body: ClientesListResponse) => body.clientes;

const EXPORT_COLUMNS = ['nome_completo', 'cpf', 'estado_civil', 'status', 'area'];
const toExportRow = (c: ClienteListItem) => ({
  nome_completo: c.nome_completo,
  cpf: c.cpf,
  estado_civil: c.estado_civil,
  status: c.status,
  area: c.area ?? '',
});

type ReportKind = 'hipossuficiencia' | 'procuracao';

// Relatórios PDF por cliente. O nome do arquivo vem do Content-Disposition do
// backend; fallbackName só é usado se o header faltar.
const REPORTS: Record<ReportKind, {
  label: string;
  path: (id: string) => string;
  fallbackName: (id: string) => string;
  errorMessage: string;
}> = {
  hipossuficiencia: {
    label: 'Declaração de Hipossuficiência',
    path: (id) => `/reports/hipossufencia/${id}`,
    fallbackName: (id) => `declaracao_hipossufencia_${id}.pdf`,
    errorMessage: 'Erro ao gerar declaração de hipossuficiência',
  },
  procuracao: {
    label: 'Procuração por Cliente',
    path: (id) => `/reports/procuracao/${id}`,
    fallbackName: (id) => `procuracao_por_cliente_${id}.pdf`,
    errorMessage: 'Erro ao gerar procuração por cliente',
  },
};

export const ClienteList: React.FC = () => {
  const navigate = useNavigate();
  const list = useEntityList({ endpoint: '/clientes', filters: FILTERS, selectRows: selectClientes });
  // O formulário edita uma cópia dos filtros da URL; "Filtrar" os aplica (e volta à página 1).
  const [form, setForm] = useState<Filtros>(list.filters);
  useEffect(() => setForm(list.filters), [list.filters]);

  // Qual relatório está sendo gerado agora (cliente + tipo); um por vez.
  const [downloading, setDownloading] = useState<{ clienteId: string; report: ReportKind } | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  // Cliente cujo diálogo "Contrato por Cliente" está aberto.
  const [contratoCliente, setContratoCliente] = useState<{ id: string; nome: string } | null>(null);
  // Contrato do cliente aberto no diálogo está sendo gerado agora.
  const [contratoGerando, setContratoGerando] = useState(false);
  // Cliente cujo diálogo "Processos por Cliente" está aberto.
  const [processosCliente, setProcessosCliente] = useState<{ id: string; nome: string } | null>(null);
  // Processos por Cliente do cliente aberto no diálogo está sendo gerado agora.
  const [processosGerando, setProcessosGerando] = useState(false);
  const reportBusy = downloading !== null || contratoGerando || processosGerando;

  const handleReport = async (e: React.MouseEvent, clienteId: string, report: ReportKind) => {
    e.stopPropagation();
    const { path, fallbackName, errorMessage } = REPORTS[report];
    setDownloadError(null);
    setDownloading({ clienteId, report });
    try {
      await apiDownload(path(clienteId), fallbackName(clienteId));
    } catch (err) {
      setDownloadError(apiErrorMessage(err, errorMessage));
    } finally {
      setDownloading(null);
    }
  };

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    list.setFilters(form);
  };

  const renderActions = (c: ClienteListItem) => {
    const contratoBusy = contratoGerando && contratoCliente?.id === c.cliente_id;
    const processosBusy = processosGerando && processosCliente?.id === c.cliente_id;
    return (
      <div className="flex flex-wrap gap-2">
        <Button variant="ghost" onClick={(e) => { e.stopPropagation(); navigate(`/clientes/${c.cliente_id}`); }}>Ver</Button>
        {(Object.keys(REPORTS) as ReportKind[]).map((report) => {
          const busy = downloading?.clienteId === c.cliente_id && downloading?.report === report;
          return (
            <Button
              key={report}
              variant="secondary"
              aria-label={`Gerar ${REPORTS[report].label} para ${c.nome_completo}`}
              aria-busy={busy}
              onClick={(e) => handleReport(e, c.cliente_id, report)}
              disabled={reportBusy}
            >
              {busy ? 'Gerando...' : REPORTS[report].label}
            </Button>
          );
        })}
        <Button
          variant="secondary"
          aria-label={`Gerar Contrato por Cliente para ${c.nome_completo}`}
          aria-busy={contratoBusy}
          onClick={(e) => { e.stopPropagation(); setContratoCliente({ id: c.cliente_id, nome: c.nome_completo }); }}
          disabled={reportBusy}
        >
          {contratoBusy ? 'Gerando...' : 'Contrato por Cliente'}
        </Button>
        <Button
          variant="secondary"
          aria-label={`Gerar Processos por Cliente para ${c.nome_completo}`}
          aria-busy={processosBusy}
          onClick={(e) => { e.stopPropagation(); setProcessosCliente({ id: c.cliente_id, nome: c.nome_completo }); }}
          disabled={reportBusy}
        >
          {processosBusy ? 'Gerando...' : 'Processos por Cliente'}
        </Button>
      </div>
    );
  };

  const columns: DataTableColumn<ClienteListItem>[] = [
    { header: 'Nome Completo', cell: (c) => c.nome_completo },
    { header: 'CPF', cell: (c) => c.cpf },
    { header: 'Estado Civil', cell: (c) => c.estado_civil },
    {
      header: 'Status',
      cell: (c) => <Badge tone={clienteStatusTone(c.status)} data-testid="status-badge">{c.status}</Badge>,
    },
    { header: 'Ações', cell: (c) => renderActions(c) },
  ];

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-primary">Clientes</h1>
        <p className="text-sm text-muted">Gestão de clientes do escritório.</p>
      </div>

      <form onSubmit={submit} className="flex flex-wrap items-end gap-4" aria-label="Filtros">
        <Input id="nome-completo" label="Nome Completo" placeholder="Buscar por nome..." value={form.nome_completo} onChange={(e) => setForm({ ...form, nome_completo: e.target.value })} />
        <Input id="cpf" label="CPF" placeholder="Buscar por CPF..." value={form.cpf} onChange={(e) => setForm({ ...form, cpf: e.target.value })} />
        <label className="text-sm font-medium text-secondary flex flex-col">Estado Civil
          <select aria-label="Estado Civil" value={form.estado_civil} onChange={(e) => setForm({ ...form, estado_civil: e.target.value })}
                  className={controlClass}>
            <option value="">Todos</option>
            <option value="Solteiro">Solteiro</option>
            <option value="Casado">Casado</option>
            <option value="Divorciado">Divorciado</option>
            <option value="Viúvo">Viúvo</option>
            <option value="Separado Judicialmente">Separado Judicialmente</option>
          </select>
        </label>
        <label className="text-sm font-medium text-secondary flex flex-col">Status
          <select aria-label="Status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}
                  className={controlClass}>
            <option value="">Todos</option>
            <option value="Ativo">Ativo</option>
            <option value="Inativo">Inativo</option>
            <option value="Bloqueado">Bloqueado</option>
          </select>
        </label>
        <label className="text-sm font-medium text-secondary flex flex-col">Área
          <select aria-label="Área" value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value })}
                  className={controlClass}>
            <option value="">Todas</option>
            {Object.values(Area).map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </label>
        <Button type="submit" variant="primary">Filtrar</Button>
      </form>

      <div className="flex justify-end">
        <ExportButtons
          title="Clientes"
          fileSlug="clientes"
          loadRows={async () => (await list.fetchAll()).map(toExportRow)}
          columns={EXPORT_COLUMNS}
          disabled={list.isLoading || list.total === 0}
        />
      </div>

      {downloadError && <p className="text-error text-sm">Erro: {downloadError}</p>}

      <DataTable
        ariaLabel="Clientes"
        columns={columns}
        rows={list.rows}
        rowKey={(c) => c.cliente_id}
        onRowClick={(c) => navigate(`/clientes/${c.cliente_id}`)}
        isLoading={list.isLoading}
        error={list.error ? listLoadError(list.error, 'clientes') : null}
        emptyState={<EmptyState title="Nenhum cliente encontrado." />}
        pagination={{ page: list.page, pageCount: list.pageCount, total: list.total, onPageChange: list.setPage }}
      />

      {contratoCliente && (
        <ContratoPorClienteDialog
          cliente={contratoCliente}
          onClose={() => setContratoCliente(null)}
          onGeneratingChange={setContratoGerando}
        />
      )}

      {processosCliente && (
        <ProcessosPorClienteDialog
          cliente={processosCliente}
          onClose={() => setProcessosCliente(null)}
          onGeneratingChange={setProcessosGerando}
        />
      )}
    </section>
  );
};