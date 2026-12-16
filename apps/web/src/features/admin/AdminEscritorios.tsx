/**
 * AdminEscritorios — lista filtrável de escritórios (ADR-0008, ADR-0012).
 *
 * Apenas admin global acessa. Lista pequena: `useEntityList` em modo cliente
 * (busca tudo e filtra/pagina em memória).
 */
import React, { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useEntityList, type EntityListFilters } from '../../hooks/useEntityList';
import { apiErrorMessage, apiFetch, listLoadError } from '../../lib/api';
import { Button, buttonClassName } from '../../ui/Button';
import { DataTable, type DataTableColumn } from '../../ui/DataTable';
import { EmptyState } from '../../ui/EmptyState';
import { Input } from '../../ui/Input';
import { useToast } from '../../ui/Toast';
import { useConfirm } from '../../ui/useConfirm';

interface EscritorioRow {
  escritorio_id: string;
  razao_social: string;
  nome_fantasia: string;
  cnpj: string;
  endereco?: string | null;
  telefone?: string | null;
  email?: string | null;
  responsavel_id?: string;
  created_at?: string | null;
  updated_at?: string | null;
}

interface EscritoriosResponse {
  status: string;
  escritorios: EscritorioRow[];
}

const ENDPOINT = '/escritorios';
const FILTERS = ['busca'] as const;
type Filtros = EntityListFilters<(typeof FILTERS)[number]>;

const selectEscritorios = (body: EscritoriosResponse) => body.escritorios;

/** Busca sem diferenciar maiúsculas em razão social, nome fantasia ou CNPJ. */
const matchesEscritorio = (e: EscritorioRow, { busca }: Filtros) => {
  const q = busca.trim().toLowerCase();
  if (!q) return true;
  return [e.razao_social, e.nome_fantasia, e.cnpj].some((v) => v?.toLowerCase().includes(q));
};

export const AdminEscritorios: React.FC = () => {
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const list = useEntityList({
    endpoint: ENDPOINT,
    filters: FILTERS,
    selectRows: selectEscritorios,
    mode: 'client',
    matches: matchesEscritorio,
  });
  const [form, setForm] = useState<Filtros>(list.filters);
  useEffect(() => setForm(list.filters), [list.filters]);

  const deletar = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/escritorios/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Escritório excluído.');
      void qc.invalidateQueries({ queryKey: ['entity-list', ENDPOINT] });
      void qc.invalidateQueries({ queryKey: ['escritorios'] });
    },
    onError: (e) => toast.error(apiErrorMessage(e, 'Erro ao excluir escritório.')),
  });

  const excluir = async (e: EscritorioRow) => {
    const ok = await confirm({
      title: 'Excluir escritório?',
      description: `O escritório "${e.nome_fantasia}" será excluído.`,
      confirmLabel: 'Excluir',
      destructive: true,
    });
    if (ok) deletar.mutate(e.escritorio_id);
  };

  const columns: DataTableColumn<EscritorioRow>[] = [
    { header: 'Razão social', cell: (e) => e.razao_social },
    { header: 'Nome fantasia', cell: (e) => e.nome_fantasia },
    { header: 'CNPJ', cell: (e) => e.cnpj, className: 'font-mono text-xs whitespace-nowrap' },
    { header: 'Endereço', cell: (e) => e.endereco || '—' },
    { header: 'Telefone', cell: (e) => e.telefone || '—' },
    { header: 'E-mail', cell: (e) => e.email || '—' },
    {
      header: 'Ações',
      cell: (e) => (
        <div className="flex gap-2">
          <Link to={`/admin/escritorios/${e.escritorio_id}/edit`} className={buttonClassName('ghost')}>Editar</Link>
          <Button type="button" variant="ghost" className="text-error" onClick={() => excluir(e)}>Excluir</Button>
        </div>
      ),
    },
  ];

  const submit = (ev: React.FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    list.setFilters(form);
  };

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-primary">Escritórios</h1>
          <p className="text-sm text-muted">Escritórios cadastrados no sistema.</p>
        </div>
        <Link to="/admin/escritorios/new" className="rounded-md bg-primary text-on-primary px-4 py-2 text-sm font-medium">
          Novo escritório
        </Link>
      </div>

      <form onSubmit={submit} className="flex flex-wrap items-end gap-4" aria-label="Filtros">
        <Input id="escritorios-busca" label="Filtrar escritórios" placeholder="Razão social, nome fantasia ou CNPJ"
               value={form.busca} onChange={(ev) => setForm({ ...form, busca: ev.target.value })} />
        <Button type="submit" variant="primary">Filtrar</Button>
      </form>

      <DataTable
        ariaLabel="Escritórios"
        columns={columns}
        rows={list.rows}
        rowKey={(e) => e.escritorio_id}
        isLoading={list.isLoading}
        error={list.error ? listLoadError(list.error, 'escritórios') : null}
        emptyState={<EmptyState title="Nenhum escritório encontrado." />}
        pagination={{ page: list.page, pageCount: list.pageCount, total: list.total, onPageChange: list.setPage }}
      />
    </section>
  );
};
