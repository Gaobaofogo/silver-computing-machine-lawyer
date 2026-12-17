import React from 'react';
import { useNavigate } from 'react-router-dom';
import { controlClass } from '../../fields';
import { useAuth } from '../auth/useAuth';
import { useEntityList } from '../../hooks/useEntityList';
import { useNovoParam } from '../../hooks/useNovoParam';
import { listLoadError } from '../../lib/api';
import { useReportDownload } from '../../hooks/useReportDownload';
import { NovoReclamadoModal } from './NovoReclamadoModal';
import { reclamadoTipoLabel, reclamadoTipoTone } from './reclamadoTipo';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { ClearFiltersButton } from '../../ui/ClearFiltersButton';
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

const selectReclamados = (body: ReclamadosListResponse) => body.reclamados;

/** Nome exibido: razão social da PJ, nome da PF (mesma regra da ordem no backend). */
const nomeExibido = (r: ReclamadoListItem) => (r.tipo === 'pj' ? r.razao ?? r.nome : r.nome) ?? '';
const documento = (r: ReclamadoListItem) => (r.tipo === 'pj' ? r.cnpj : r.cpf) ?? '';

export const ReclamadoList: React.FC = () => {
  const navigate = useNavigate();
  const list = useEntityList({ endpoint: '/reclamados', filters: FILTERS, selectRows: selectReclamados });
  const { user } = useAuth();
  const podeCadastrar = user?.role === 'admin' || user?.role === 'advogado';
  const [novoAberto, setNovoAberto] = useNovoParam();

  // Reclamado cujo relatório está sendo gerado agora; um por vez.
  const { downloading: downloadingId, error: downloadError, download } = useReportDownload();

  const handleProcessosPorReclamado = (e: React.MouseEvent, reclamadoId: string) => {
    e.stopPropagation();
    return download(
      reclamadoId,
      `/reports/processos-por-reclamado/${reclamadoId}`,
      `processos_por_reclamado_${reclamadoId}.pdf`,
      'Erro ao gerar relatório de processos por reclamado',
    );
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

      {/* Tipo aplica na hora; os campos de texto, após a pausa de digitação. */}
      <form {...list.filterFormProps} className="flex flex-wrap items-end gap-4" aria-label="Filtros">
        <label className="text-sm font-medium text-secondary flex flex-col">Tipo
          <select aria-label="Tipo" value={list.filterInputs.tipo} onChange={(e) => list.editFilters({ tipo: e.target.value })} className={controlClass}>
            <option value="">Todos</option>
            <option value="pf">{reclamadoTipoLabel('pf')}</option>
            <option value="pj">{reclamadoTipoLabel('pj')}</option>
          </select>
        </label>
        <Input id="nome" label="Nome" placeholder="Buscar por nome..." value={list.filterInputs.nome} onChange={(e) => list.editFilters({ nome: e.target.value }, { debounce: true })} />
        <Input id="razao" label="Razão Social" placeholder="Buscar por razão social..." value={list.filterInputs.razao} onChange={(e) => list.editFilters({ razao: e.target.value }, { debounce: true })} />
        <Input id="cpf" label="CPF" placeholder="Buscar por CPF..." value={list.filterInputs.cpf} onChange={(e) => list.editFilters({ cpf: e.target.value }, { debounce: true })} />
        <Input id="cnpj" label="CNPJ" placeholder="Buscar por CNPJ..." value={list.filterInputs.cnpj} onChange={(e) => list.editFilters({ cnpj: e.target.value }, { debounce: true })} />
        <ClearFiltersButton onClick={list.clearFilters} />
      </form>

      {podeCadastrar && (
        <div className="flex justify-end gap-2">
          <Button type="button" variant="primary" onClick={() => setNovoAberto(true)}>Novo Reclamado</Button>
        </div>
      )}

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

      {podeCadastrar && novoAberto && (
        <NovoReclamadoModal onSuccess={() => setNovoAberto(false)} onCancel={() => setNovoAberto(false)} />
      )}
    </section>
  );
};
