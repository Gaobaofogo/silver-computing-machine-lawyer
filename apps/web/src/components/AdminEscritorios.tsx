/**
 * AdminEscritorios — Lista paginada e filtrável de escritórios (ADR-0008).
 *
 * Apenas admin global acessa. Cada linha exibe razão social, nome fantasia,
 * CNPJ, telefone, e-mail e ações editar / excluir.
 */
import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { apiFetch, ApiError } from '../lib/api';
import type { Office } from '../contexts/OfficeContext';
import { useToast } from './ui/Toast';
import { useConfirm } from './ui/useConfirm';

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

export const AdminEscritorios: React.FC = () => {
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const [filtro, setFiltro] = useState('');
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 10;

  const { data, isLoading, error } = useQuery<EscritoriosResponse>({
    queryKey: ['escritorios'],
    queryFn: () => apiFetch<EscritoriosResponse>('/escritorios'),
  });

  const deletar = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/escritorios/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Escritório excluído.');
      void qc.invalidateQueries({ queryKey: ['escritorios'] });
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? (e.body as { detail?: unknown } | null)?.detail : undefined;
      toast.error(typeof detail === 'string' ? detail : 'Erro ao excluir escritório.');
    },
  });

  if (isLoading) return <p className="p-6">Carregando escritórios…</p>;
  if (error) return <p role="alert" className="p-6 text-error">Erro ao carregar escritórios.</p>;

  const all = data?.escritorios ?? [];
  const q = filtro.trim().toLowerCase();
  const filtered = all.filter((e) =>
    e.razao_social.toLowerCase().includes(q) ||
    e.nome_fantasia.toLowerCase().includes(q) ||
    e.cnpj.toLowerCase().includes(q),
  );
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <section className="p-6 space-y-4">
      <h1 className="text-2xl font-bold text-primary">Escritórios</h1>
      <div className="flex gap-2">
        <input
          aria-label="Filtrar escritórios"
          placeholder="Filtrar por razão social, nome fantasia ou CNPJ"
          value={filtro}
          onChange={(e) => {
            setFiltro(e.target.value);
            setPage(1);
          }}
          className="rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary flex-1"
        />
        <Link
          to="/admin/escritorios/new"
          className="rounded bg-primary text-on-primary px-4 py-2 hover:bg-primary"
        >
          Novo escritório
        </Link>
      </div>
      <table className="min-w-full text-sm border">
        <thead>
          <tr>
            {['Razão social', 'Nome fantasia', 'CNPJ', 'Endereço', 'Telefone', 'E‑mail', 'Ações'].map(
              (h) => <th key={h} className="border px-2 py-1 text-left">{h}</th>,
            )}
          </tr>
        </thead>
        <tbody>
          {paged.length === 0 ? (
            <tr><td colSpan={7} className="border px-2 py-1 text-center text-muted">Nenhum escritório encontrado.</td></tr>
          ) : (
            paged.map((e) => (
              <tr key={e.escritorio_id}>
                <td className="border px-2 py-1">{e.razao_social}</td>
                <td className="border px-2 py-1">{e.nome_fantasia}</td>
                <td className="border px-2 py-1 font-mono text-xs">{e.cnpj}</td>
                <td className="border px-2 py-1">{e.endereco ?? '—'}</td>
                <td className="border px-2 py-1">{e.telefone ?? '—'}</td>
                <td className="border px-2 py-1">{e.email ?? '—'}</td>
                <td className="border px-2 py-1 space-x-2">
                  <Link to={`/admin/escritorios/${e.escritorio_id}/edit`} className="underline text-primary">Editar</Link>
                  <button
                    onClick={async () => {
                      const ok = await confirm({
                        title: 'Excluir escritório?',
                        description: `O escritório "${e.nome_fantasia}" será excluído.`,
                        confirmLabel: 'Excluir',
                        destructive: true,
                      });
                      if (ok) deletar.mutate(e.escritorio_id);
                    }}
                    className="underline text-error"
                  >
                    Excluir
                  </button>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
      {totalPages > 1 && (
        <div className="flex items-center gap-2 text-sm">
          <span>Página {page} de {totalPages}</span>
          <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1} className="underline">Anterior</button>
          <button onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page >= totalPages} className="underline">Próxima</button>
        </div>
      )}
    </section>
  );
};