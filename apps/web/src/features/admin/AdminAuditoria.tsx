import React from 'react';
import { useEntityList } from '../../hooks/useEntityList';
import { listLoadError } from '../../lib/api';
import type { LogAcesso, LogsResponse } from '../../types/api';
import { DataTable, type DataTableColumn } from '../../ui/DataTable';
import { EmptyState } from '../../ui/EmptyState';
import { Input } from '../../ui/Input';

// `busca` casa com a operação ou o path (backend: GET /admin/logs_acesso?busca=).
const FILTERS = ['busca'] as const;

const selectLogs = (body: LogsResponse) => body.logs;

const formatTs = (ts: string | null) => (ts ? new Date(ts).toLocaleString('pt-BR') : '—');

const COLUMNS: DataTableColumn<LogAcesso>[] = [
  { header: 'Data/hora', cell: (l) => formatTs(l.ts), className: 'whitespace-nowrap' },
  { header: 'Operação', cell: (l) => l.op },
  { header: 'Path', cell: (l) => l.path, className: 'font-mono text-xs' },
  { header: 'Status', cell: (l) => l.status_code ?? '—' },
  { header: 'Papel', cell: (l) => l.role ?? '—' },
  { header: 'Usuário', cell: (l) => l.user_id ?? '—', className: 'font-mono text-xs' },
  { header: 'Escritório', cell: (l) => l.escritorio_id ?? '—', className: 'font-mono text-xs' },
  { header: 'IP', cell: (l) => l.ip ?? '—' },
];

/** AdminAuditoria — log de acesso LGPD (ADR-0007), paginado no servidor, mais novo primeiro. */
export const AdminAuditoria: React.FC = () => {
  const list = useEntityList({ endpoint: '/admin/logs_acesso', filters: FILTERS, selectRows: selectLogs });

  // Enter só aplica a busca pendente: nada de envio nativo do formulário.
  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    list.flushFilters();
  };

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-primary">Auditoria LGPD</h1>
        <p className="text-sm text-muted">Acessos a dados pessoais, do mais recente ao mais antigo.</p>
      </div>

      <form onSubmit={submit} className="flex flex-wrap items-end gap-4" aria-label="Filtros" noValidate>
        <Input id="auditoria-busca" label="Buscar (operação ou path)" placeholder="GET, /clientes…"
               value={list.filterInputs.busca}
               onChange={(e) => list.editFilters({ busca: e.target.value }, { debounce: true })} />
      </form>

      <DataTable
        ariaLabel="Auditoria"
        columns={COLUMNS}
        rows={list.rows}
        rowKey={(l) => l.log_id}
        isLoading={list.isLoading}
        error={list.error ? listLoadError(list.error, 'logs') : null}
        emptyState={<EmptyState title="Nenhum acesso registrado." />}
        pagination={{ page: list.page, pageCount: list.pageCount, total: list.total, onPageChange: list.setPage }}
      />
    </section>
  );
};
