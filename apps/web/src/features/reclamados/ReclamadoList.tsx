import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { controlClass } from '../../fields';
import { useEntityList } from '../../hooks/useEntityList';
import { apiDownload, apiErrorMessage, listLoadError } from '../../lib/api';
import { ExportButtons } from '../../ui/ExportButtons';
import { reclamadoTipoLabel, reclamadoTipoTone } from './reclamadoTipo';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { DataTable, type DataTableColumn } from '../../ui/DataTable';
import { EmptyState } from '../../ui/EmptyState';
import { Input } from '../../ui/Input';

interface ReclamadoListItem {
  reclamado_id: string;
  tipo: 'pf' | 'pj';
  nome?: string | null;
  razao?: string | null;
  cpf?: string | null;
  cnpj?: string | null;
}

interface ReclamadosListResponse {
  status: string;
  reclamados: ReclamadoListItem[];
  total: number;
}

const FILTERS = ['tipo', 'nome', 'razao', 'cpf', 'cnpj'] as const;
type Filtros = Record<(typeof FILTERS)[number], string>;

const selectReclamados = (body: ReclamadosListResponse) => body.reclamados;

/** Nome exibido: razão social da PJ, nome da PF (mesma regra da ordem no backend). */
const nomeExibido = (r: ReclamadoListItem) => (r.tipo === 'pj' ? r.razao ?? r.nome : r.nome) ?? '';
const documento = (r: ReclamadoListItem) => (r.tipo === 'pj' ? r.cnpj : r.cpf) ?? '';

const EXPORT_COLUMNS = ['tipo', 'nome', 'razao', 'cpf', 'cnpj'];
const toExportRow = (r: ReclamadoListItem) => ({
  tipo: r.tipo,
  nome: r.nome ?? '',
  razao: r.razao ?? '',
  cpf: r.cpf ?? '',
  cnpj: r.cnpj ?? '',
});


export const ReclamadoList: React.FC = () => {
  const navigate = useNavigate();
  const list = useEntityList({ endpoint: '/reclamados', filters: FILTERS, selectRows: selectReclamados });
  // O formulário edita uma cópia dos filtros da URL; "Filtrar" os aplica (e volta à página 1).
  const [form, setForm] = useState<Filtros>(list.filters);
  useEffect(() => setForm(list.filters), [list.filters]);

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    list.setFilters(form);
  };

  // Reclamado cujo relatório está sendo gerado agora; um por vez.
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const handleProcessosPorReclamado = async (e: React.MouseEvent, reclamadoId: string) => {
    e.stopPropagation();
    setDownloadError(null);
    setDownloadingId(reclamadoId);
    try {
      await apiDownload(`/reports/processos-por-reclamado/${reclamadoId}`, `processos_por_reclamado_${reclamadoId}.pdf`);
    } catch (err) {
      setDownloadError(apiErrorMessage(err, 'Erro ao gerar relatório de processos por reclamado'));
    } finally {
      setDownloadingId(null);
    }
  };

  const columns: DataTableColumn<ReclamadoListItem>[] = [
    {
      header: 'Tipo',
      cell: (r) => <Badge tone={reclamadoTipoTone(r.tipo)} data-testid="tipo-badge">{reclamadoTipoLabel(r.tipo)}</Badge>,
    },
    { header: 'Nome/Razão Social', cell: nomeExibido },
    { header: 'CPF/CNPJ', cell: documento },
    {
      header: 'Ações',
      cell: (r) => (
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="ghost" onClick={(e) => { e.stopPropagation(); navigate(`/reclamados/${r.reclamado_id}`); }}>
            Ver
          </Button>
          <Button
            type="button"
            variant="secondary"
            aria-label={`Gerar Processos por Reclamado para ${nomeExibido(r)}`}
            aria-busy={downloadingId === r.reclamado_id}
            onClick={(e) => handleProcessosPorReclamado(e, r.reclamado_id)}
            disabled={downloadingId !== null}
          >
            {downloadingId === r.reclamado_id ? 'Gerando...' : 'Processos por Reclamado'}
          </Button>
        </div>
      ),
    },
  ];

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-primary">Reclamados</h1>
        <p className="text-sm text-muted">Pessoas físicas e jurídicas reclamadas nos processos do escritório.</p>
      </div>

      <form onSubmit={submit} className="flex flex-wrap items-end gap-4" aria-label="Filtros">
        <label className="text-sm font-medium text-secondary flex flex-col">Tipo
          <select aria-label="Tipo" value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value })} className={controlClass}>
            <option value="">Todos</option>
            <option value="pf">{reclamadoTipoLabel('pf')}</option>
            <option value="pj">{reclamadoTipoLabel('pj')}</option>
          </select>
        </label>
        <Input id="nome" label="Nome" placeholder="Buscar por nome..." value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} />
        <Input id="razao" label="Razão Social" placeholder="Buscar por razão social..." value={form.razao} onChange={(e) => setForm({ ...form, razao: e.target.value })} />
        <Input id="cpf" label="CPF" placeholder="Buscar por CPF..." value={form.cpf} onChange={(e) => setForm({ ...form, cpf: e.target.value })} />
        <Input id="cnpj" label="CNPJ" placeholder="Buscar por CNPJ..." value={form.cnpj} onChange={(e) => setForm({ ...form, cnpj: e.target.value })} />
        <Button type="submit" variant="primary">Filtrar</Button>
      </form>

      <div className="flex justify-end">
        <ExportButtons
          title="Reclamados"
          fileSlug="reclamados"
          loadRows={async () => (await list.fetchAll()).map(toExportRow)}
          columns={EXPORT_COLUMNS}
          disabled={list.isLoading || list.total === 0}
        />
      </div>

      {downloadError && <p className="text-error text-sm" aria-live="polite">Erro: {downloadError}</p>}

      <DataTable
        ariaLabel="Reclamados"
        columns={columns}
        rows={list.rows}
        rowKey={(r) => r.reclamado_id}
        onRowClick={(r) => navigate(`/reclamados/${r.reclamado_id}`)}
        isLoading={list.isLoading}
        error={list.error ? listLoadError(list.error, 'reclamados') : null}
        emptyState={<EmptyState title="Nenhum reclamado encontrado." />}
        pagination={{ page: list.page, pageCount: list.pageCount, total: list.total, onPageChange: list.setPage }}
      />
    </section>
  );
};
