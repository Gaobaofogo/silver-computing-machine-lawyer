import React from 'react';
import { useNavigate } from 'react-router-dom';
import { canAddRecord } from '../auth/permissions';
import { useAuth } from '../auth/useAuth';
import { useEntityList } from '../../hooks/useEntityList';
import { useNovoParam } from '../../hooks/useNovoParam';
import { listLoadError } from '../../lib/api';
import { Area } from '../../types/api';
import { clienteStatusTone } from './clienteStatus';
import { useClienteRelatorios } from './clienteRelatorios';
import { NovoClienteModal } from './NovoClienteModal';
import { ActionMenu } from '../../ui/ActionMenu';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { ClearFiltersButton } from '../../ui/ClearFiltersButton';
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

const selectClientes = (body: ClientesListResponse) => body.clientes;

export const ClienteList: React.FC = () => {
  const navigate = useNavigate();
  const list = useEntityList({ endpoint: '/clientes', filters: FILTERS, selectRows: selectClientes });
  const { user } = useAuth();
  const canAdd = canAddRecord(user);
  const [novoAberto, setNovoAberto] = useNovoParam();
  // Texto aplica após a pausa de digitação; seleções aplicam na hora (levando o texto pendente).
  const form = list.filterInputs;

  const relatorios = useClienteRelatorios();

  const columns: DataTableColumn<ClienteListItem>[] = [
    { header: 'Nome Completo', cell: (c) => c.nome_completo },
    { header: 'CPF', cell: (c) => c.cpf },
    { header: 'Estado Civil', cell: (c) => c.estado_civil },
    {
      header: 'Status',
      cell: (c) => <Badge tone={clienteStatusTone(c.status)} data-testid="status-badge">{c.status}</Badge>,
    },
    {
      key: 'acoes',
      header: <span className="sr-only">Ações</span>,
      cell: (c) => (
        <ActionMenu
          trigger="icon"
          label={`Ações para ${c.nome_completo}`}
          {...relatorios.menuFor({ id: c.cliente_id, nome: c.nome_completo })}
        />
      ),
    },
  ];

  return (
    <section className="space-y-6">
      <form {...list.filterFormProps} className="flex flex-wrap items-end gap-4" aria-label="Filtros">
        <Input id="nome-completo" label="Nome Completo" placeholder="Buscar por nome..." value={form.nome_completo}
               onChange={(e) => list.editFilters({ nome_completo: e.target.value }, { debounce: true })} />
        <Input id="cpf" label="CPF" placeholder="Buscar por CPF..." value={form.cpf}
               onChange={(e) => list.editFilters({ cpf: e.target.value }, { debounce: true })} />
        <label className="text-sm font-medium text-secondary flex flex-col">Estado Civil
          <select aria-label="Estado Civil" value={form.estado_civil} onChange={(e) => list.editFilters({ estado_civil: e.target.value })}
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
          <select aria-label="Status" value={form.status} onChange={(e) => list.editFilters({ status: e.target.value })}
                  className={controlClass}>
            <option value="">Todos</option>
            <option value="Ativo">Ativo</option>
            <option value="Inativo">Inativo</option>
            <option value="Bloqueado">Bloqueado</option>
          </select>
        </label>
        <label className="text-sm font-medium text-secondary flex flex-col">Área
          <select aria-label="Área" value={form.area} onChange={(e) => list.editFilters({ area: e.target.value })}
                  className={controlClass}>
            <option value="">Todas</option>
            {Object.values(Area).map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </label>
        <ClearFiltersButton onClick={list.clearFilters} />
      </form>

      {canAdd && (
        <div className="flex justify-end gap-2">
          <Button type="button" variant="primary" onClick={() => setNovoAberto(true)}>Novo Cliente</Button>
        </div>
      )}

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

      {relatorios.dialogs}

      {canAdd && novoAberto && (
        <NovoClienteModal onSuccess={() => setNovoAberto(false)} onCancel={() => setNovoAberto(false)} />
      )}
    </section>
  );
};