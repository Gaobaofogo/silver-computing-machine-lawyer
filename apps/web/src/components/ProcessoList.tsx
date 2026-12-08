import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import { Area, Rito } from '../types/api';
import { ExportButtons } from './ExportButtons';
import { NovoProcessoModal } from './NovoProcessoModal';
import { Button } from './ui/Button';
import { Toast } from './ui/Toast';

export interface ProcessoListItem {
  processo_id?: string;
  id?: string;
  id_cliente?: string | null;
  id_reclamado?: string | null;
  numero_processo: string;
  data_autua?: string | null;
  data_autuacao?: string | null;
  valor_causa?: string | null;
  id_area: string;
  id_rito: string;
  status: string;
}

export interface ProcessosListResponse { status: string; processos: ProcessoListItem[] }

interface Filtros { area: string; rito: string; data_autuacao_de: string; data_autuacao_ate: string; id_reclamado: string }
const VAZIO: Filtros = { area: '', rito: '', data_autuacao_de: '', data_autuacao_ate: '', id_reclamado: '' };

const STATUS_BADGE: Record<string, string> = {
  'Cadastrado': 'bg-surface/10 text-muted border-border',
  'Em Andamento': 'bg-warning/10 text-warning border-warning/30',
  'Concluido': 'bg-success/10 text-success border-success/30',
  'Arquivado': 'bg-error/10 text-error border-error/30',
};

const EXPORT_COLUMNS = ['numero_processo', 'id_area', 'id_rito', 'data_autuacao', 'valor_causa', 'status'];

const buildQuery = (f: Filtros) => {
  const p = new URLSearchParams();
  if (f.area) p.set('area', f.area);
  if (f.rito) p.set('rito', f.rito);
  if (f.data_autuacao_de) p.set('data_autuacao_de', f.data_autuacao_de);
  if (f.data_autuacao_ate) p.set('data_autuacao_ate', f.data_autuacao_ate);
  if (f.id_reclamado) p.set('id_reclamado', f.id_reclamado);
  const qs = p.toString();
  return qs ? `/processos?${qs}` : '/processos';
};

export const ProcessoList: React.FC = () => {
  const navigate = useNavigate();
  const [form, setForm] = useState<Filtros>(VAZIO);
  const [filtros, setFiltros] = useState<Filtros>(VAZIO);
  // O modal "Novo Processo" vive na URL (?novo=1) para que /processos/novo continue funcionando.
  const [searchParams, setSearchParams] = useSearchParams();
  const novoAberto = searchParams.get('novo') === '1';
  const setNovoAberto = (aberto: boolean) =>
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (aberto) next.set('novo', '1');
      else next.delete('novo');
      return next;
    }, { replace: true });
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const { data, error, isLoading } = useQuery({
    queryKey: ['processos', filtros],
    queryFn: () => apiFetch<ProcessosListResponse>(buildQuery(filtros)),
    retry: false,
  });

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFiltros(form);
  };

  const processos = data?.processos ?? [];
  const exportRows = processos.map((p) => ({
    numero_processo: p.numero_processo,
    id_area: p.id_area,
    id_rito: p.id_rito,
    data_autuacao: p.data_autua ?? p.data_autuacao,
    valor_causa: p.valor_causa == null ? '' : p.valor_causa,
    status: p.status,
  }));
  const apiError = error as (Error & { status?: number }) | null;

  return (
    <section className="p-6 space-y-4">
      <h1 className="text-2xl font-semibold text-primary">Processos</h1>

      <form onSubmit={submit} className="flex flex-wrap items-end gap-3" aria-label="Filtros">
        <label className="text-xs font-semibold text-secondary flex flex-col">Área
          <select aria-label="Área" value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value })}
                  className="w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary">
            <option value="">Todas</option>
            {Object.values(Area).map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>
        </label>

        <label className="text-xs font-semibold text-secondary flex flex-col">Rito
          <select aria-label="Rito" value={form.rito} onChange={(e) => setForm({ ...form, rito: e.target.value })}
                  className="w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary">
            <option value="">Todas</option>
            {Object.values(Rito).map((r) => (
              <option key={r} value={r}>{r}</option>
            ))}
          </select>
        </label>

        <label className="text-xs font-semibold text-secondary flex flex-col">De
          <input aria-label="Data autuação de" type="date" value={form.data_autuacao_de}
                 onChange={(e) => setForm({ ...form, data_autuacao_de: e.target.value })}
                 className="w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary" />
        </label>

        <label className="text-xs font-semibold text-secondary flex flex-col">Até
          <input aria-label="Data autuação até" type="date" value={form.data_autuacao_ate}
                 onChange={(e) => setForm({ ...form, data_autuacao_ate: e.target.value })}
                 className="w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary" />
        </label>

        <label className="text-xs font-semibold text-secondary flex flex-col">id_reclamado (opcional)
          <input aria-label="id_reclamado (opcional)" type="text" value={form.id_reclamado}
                 onChange={(e) => setForm({ ...form, id_reclamado: e.target.value })}
                 className="w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary" />
        </label>

        <button type="submit" className="px-3 py-1.5 rounded bg-primary text-white text-sm hover:bg-primary/90 transition-colors">
          Filtrar
        </button>
      </form>

      <div className="flex justify-end gap-2">
        <Button variant="primary" onClick={() => setNovoAberto(true)}>Novo Processo</Button>
        <ExportButtons entityType="processos" rows={exportRows} columns={EXPORT_COLUMNS} disabled={isLoading} />
      </div>

      {apiError && <p role="alert" className="text-error text-sm">Erro ao carregar processos (verifique os filtros).</p>}
      {isLoading && <p className="text-muted text-sm">Carregando…</p>}

      <table className="w-full text-sm border-collapse bg-card">
        <thead>
          <tr className="text-left border-b border-border">
            <th className="py-2 px-3 text-sm font-semibold text-secondary">Número CNJ</th><th className="py-2 px-3 text-sm font-semibold text-secondary">Área</th><th className="py-2 px-3 text-sm font-semibold text-secondary">Rito</th><th className="py-2 px-3 text-sm font-semibold text-secondary">Data autuação</th><th className="py-2 px-3 text-sm font-semibold text-secondary">Valor</th><th className="py-2 px-3 text-sm font-semibold text-secondary">Status</th>
          </tr>
        </thead>
        <tbody>
          {processos.map((p) => {
            const pid = p.processo_id ?? p.id ?? '';
            const dataAut = p.data_autua ?? p.data_autuacao ?? '—';
            const cls = STATUS_BADGE[p.status] ?? 'bg-surface/10 text-muted border-border';
            return (
              <tr key={pid} onClick={() => navigate(`/processos/${pid}`)}
                  className="border-b border-border hover:bg-surface/5 cursor-pointer transition-colors">
                <td className="py-2 px-3">{p.numero_processo}</td>
                <td className="py-2 px-3">{p.id_area}</td>
                <td className="py-2 px-3">{p.id_rito}</td>
                <td className="py-2 px-3">{dataAut}</td>
                <td className="py-2 px-3">{p.valor_causa == null ? '—' : p.valor_causa}</td>
                <td className="py-2 px-3"><span data-testid="status-badge" className={`inline-flex items-center px-2 py-0.5 rounded-full border text-xs font-semibold ${cls}`}>{p.status}</span></td>
              </tr>
            );
          })}
          {!isLoading && processos.length === 0 && (
            <tr><td colSpan={6} className="py-4 text-muted text-center">Nenhum processo encontrado.</td></tr>
          )}
        </tbody>
      </table>

      {novoAberto && (
        <NovoProcessoModal
          onClose={() => setNovoAberto(false)}
          onCreated={() => { setNovoAberto(false); setToast('Processo cadastrado com sucesso.'); }}
        />
      )}
      {toast && <Toast message={toast} onClose={() => setToast(null)} />}
    </section>
  );
};