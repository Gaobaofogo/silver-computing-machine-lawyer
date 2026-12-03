/**
 * ProcessoList — listagem de processos com filtros (F4).
 * Dados: GET /processos?area=&rito=&data_autuacao_de=&data_autuacao_ate=&id_reclamado=
 * valor_causa pode ser removido p/ assistente pelo backend → exibe '—' quando ausente.
 * id_reclamado: GET /reclamados ausente no backend → campo texto livre "id_reclamado (opcional)".
 */
import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import { Area, Rito } from '../types/api';
import { ExportButtons } from './ExportButtons';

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

const STATUS_BADGE: Record<string, string> = {
  'Cadastrado': 'bg-zinc-100 text-zinc-800 border-zinc-300',
  'Em Andamento': 'bg-amber-100 text-amber-900 border-amber-400',
  'Concluido': 'bg-emerald-100 text-emerald-900 border-emerald-400',
  'Arquivado': 'bg-rose-100 text-rose-900 border-rose-400',
};

const EXPORT_COLUMNS = ['numero_processo', 'id_area', 'id_rito', 'data_autuacao', 'valor_causa', 'status'];

export const ProcessoList: React.FC = () => {
  const navigate = useNavigate();
  const [form, setForm] = useState<Filtros>(VAZIO);
  const [filtros, setFiltros] = useState<Filtros>(VAZIO);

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
    data_autuacao: p.data_autuacao ?? p.data_autua ?? '',
    valor_causa: p.valor_causa == null ? '' : p.valor_causa,
    status: p.status,
  }));
  const apiError = error as (Error & { status?: number }) | null;

  return (
    <section className="p-6 space-y-4">
      <h1 className="text-2xl font-bold text-blue-900">Processos</h1>

      <form onSubmit={submit} className="flex flex-wrap items-end gap-3" aria-label="Filtros">
        <label className="text-xs font-semibold text-slate-700 flex flex-col">Área
          <select aria-label="Área" value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value })}
                  className="border rounded px-2 py-1">
            <option value="">Todas</option>
            {Object.values(Area).map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </label>
        <label className="text-xs font-semibold text-slate-700 flex flex-col">Rito
          <select aria-label="Rito" value={form.rito} onChange={(e) => setForm({ ...form, rito: e.target.value })}
                  className="border rounded px-2 py-1">
            <option value="">Todos</option>
            {Object.values(Rito).map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </label>
        <label className="text-xs font-semibold text-slate-700 flex flex-col">De
          <input aria-label="Data autuação de" type="date" value={form.data_autuacao_de}
                 onChange={(e) => setForm({ ...form, data_autuacao_de: e.target.value })}
                 className="border rounded px-2 py-1" />
        </label>
        <label className="text-xs font-semibold text-slate-700 flex flex-col">Até
          <input aria-label="Data autuação até" type="date" value={form.data_autuacao_ate}
                 onChange={(e) => setForm({ ...form, data_autuacao_ate: e.target.value })}
                 className="border rounded px-2 py-1" />
        </label>
        <label className="text-xs font-semibold text-slate-700 flex flex-col">id_reclamado (opcional)
          <input aria-label="id_reclamado (opcional)" type="text" value={form.id_reclamado}
                 placeholder="id_reclamado (opcional)"
                 onChange={(e) => setForm({ ...form, id_reclamado: e.target.value })}
                 className="border rounded px-2 py-1" />
        </label>
        <button type="submit" className="px-3 py-1.5 rounded bg-blue-800 text-white text-sm">Filtrar</button>
      </form>

      <div className="flex justify-end">
        <ExportButtons entityType="processos" rows={exportRows} columns={EXPORT_COLUMNS} disabled={isLoading} />
      </div>

      {apiError && <p role="alert" className="text-rose-700 text-sm">Erro ao carregar processos (verifique os filtros).</p>}
      {isLoading && <p className="text-slate-500 text-sm">Carregando…</p>}

      <table className="w-full text-sm border-collapse">
        <thead>
          <tr className="text-left border-b border-slate-200">
            <th className="py-2">Número CNJ</th><th>Área</th><th>Rito</th><th>Data autuação</th><th>Valor</th><th>Status</th>
          </tr>
        </thead>
        <tbody>
          {processos.map((p) => {
            const pid = p.processo_id ?? p.id ?? '';
            const dataAut = p.data_autua ?? p.data_autuacao ?? '—';
            const cls = STATUS_BADGE[p.status] ?? 'bg-slate-100 text-slate-800 border-slate-300';
            return (
              <tr key={pid} onClick={() => navigate(`/processos/${pid}`)}
                  className="border-b border-slate-100 hover:bg-slate-50 cursor-pointer">
                <td className="py-2">{p.numero_processo}</td>
                <td>{p.id_area}</td>
                <td>{p.id_rito}</td>
                <td>{dataAut}</td>
                <td>{p.valor_causa == null ? '—' : p.valor_causa}</td>
                <td><span data-testid="status-badge" className={`inline-flex items-center px-2 py-0.5 rounded-full border text-xs font-semibold ${cls}`}>{p.status}</span></td>
              </tr>
            );
          })}
          {!isLoading && processos.length === 0 && (
            <tr><td colSpan={6} className="py-4 text-slate-500">Nenhum processo encontrado.</td></tr>
          )}
        </tbody>
      </table>
    </section>
  );
};
