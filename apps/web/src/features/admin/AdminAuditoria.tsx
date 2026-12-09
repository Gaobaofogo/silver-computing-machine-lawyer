import React, { useEffect, useState } from 'react';
import { useEntityList } from '../../hooks/useEntityList';
import { apiErrorMessage } from '../../lib/api';
import type { LogAcesso, LogsResponse } from '../../types/api';
import { Button } from '../../ui/Button';
import { DataTable, type DataTableColumn } from '../../ui/DataTable';
import { EmptyState } from '../../ui/EmptyState';
import { Input } from '../../ui/Input';

// `busca` casa com a operação ou o path (backend: GET /admin/logs_acesso?busca=).
const FILTERS = ['busca'] as const;
type Filtros = Record<(typeof FILTERS)[number], string>;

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
  const [form, setForm] = useState<Filtros>(list.filters);
  useEffect(() => setForm(list.filters), [list.filters]);

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    list.setFilters(form);
  };

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-primary">Auditoria LGPD</h1>
        <p className="text-sm text-muted">Acessos a dados pessoais, do mais recente ao mais antigo.</p>
      </div>

      <form onSubmit={submit} className="flex flex-wrap items-end gap-4" aria-label="Filtros">
        <Input id="auditoria-busca" label="Buscar (operação ou path)" placeholder="GET, /clientes…"
               value={form.busca} onChange={(e) => setForm({ ...form, busca: e.target.value })} />
        <Button type="submit" variant="primary">Filtrar</Button>
      </form>

      <DataTable
        ariaLabel="Auditoria"
        columns={COLUMNS}
        rows={list.rows}
        rowKey={(l) => l.log_id}
        isLoading={list.isLoading}
        error={list.error ? apiErrorMessage(list.error, 'Erro ao carregar logs.') : null}
        emptyState={<EmptyState title="Nenhum acesso registrado." />}
        pagination={{ page: list.page, pageCount: list.pageCount, total: list.total, onPageChange: list.setPage }}
      />
    </section>
  );
};
