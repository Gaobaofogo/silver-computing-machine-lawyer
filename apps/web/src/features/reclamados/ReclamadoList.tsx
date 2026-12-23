import React from 'react';
import { useNavigate } from 'react-router-dom';
import { controlClass } from '../../fields';
import { canAddRecord } from '../auth/permissions';
import { useAuth } from '../auth/useAuth';
import { useEntityList } from '../../hooks/useEntityList';
import { useNovoParam } from '../../hooks/useNovoParam';
import { listLoadError } from '../../lib/api';
import { useReclamadoRelatorios } from './reclamadoRelatorios';
import { NovoReclamadoModal } from './NovoReclamadoModal';
import { reclamadoTipoLabel, reclamadoTipoTone } from './reclamadoTipo';
import { ActionMenu } from '../../ui/ActionMenu';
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
  const canAdd = canAddRecord(user);
  const [novoAberto, setNovoAberto] = useNovoParam();

  const relatorios = useReclamadoRelatorios();

  const columns: DataTableColumn<ReclamadoListItem>[] = [
    {
      header: 'Tipo',
      cell: (r) => <Badge tone={reclamadoTipoTone(r.tipo)} data-testid="tipo-badge">{reclamadoTipoLabel(r.tipo)}</Badge>,
    },
    { header: 'Nome/Razão Social', cell: nomeExibido },
    { header: 'CPF/CNPJ', cell: documento },
    {
      key: 'acoes',
      header: <span className="sr-only">Ações</span>,
      cell: (r) => (
        <ActionMenu trigger="icon" label={`Ações para ${nomeExibido(r)}`} {...relatorios.menuFor(r.reclamado_id)} />
      ),
    },
  ];

  return (
    <section className="space-y-6">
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

      {canAdd && (
        <div className="flex justify-end gap-2">
          <Button type="button" variant="primary" onClick={() => setNovoAberto(true)}>Novo Reclamado</Button>
        </div>
      )}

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

      {canAdd && novoAberto && (
        <NovoReclamadoModal onSuccess={() => setNovoAberto(false)} onCancel={() => setNovoAberto(false)} />
      )}
    </section>
  );
};
