import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import { ExportButtons } from './ExportButtons';

export type ReclamadoListItem = {
  reclamado_id?: string;
  id?: string;
  id_cliente?: string | null;
  tipo: 'pf' | 'pj';
  razao?: string | null;
  nome: string;
  cpf: string;
  cnpj: string;
  estado_civil: string | null;
  created_at?: string;
};

export interface ReclamadosListResponse { status: string; reclamados: ReclamadoListItem[] }

interface Filtros { tipo: string; nome: string; cpf: string; cnpj: string; razao: string }
const VAZIO: Filtros = { tipo: '', nome: '', cpf: '', cnpj: '', razao: '' };

const STATUS_BADGE: Record<string, string> = {
  'Cadastrado': 'bg-surface/10 text-muted border-border',
  'Em Andamento': 'bg-warning/10 text-warning border-warning/30',
  'Concluido': 'bg-success/10 text-success border-success/30',
  'Arquivado': 'bg-error/10 text-error border-error/30',
};

const EXPORT_COLUMNS = ['tipo', 'nome', 'cpf', 'cnpj', 'razao', 'estado_civil'];

const buildQuery = (f: Filtros) => {
  const p = new URLSearchParams();
  if (f.tipo) p.set('tipo', f.tipo);
  if (f.nome) p.set('nome', f.nome);
  if (f.cpf) p.set('cpf', f.cpf);
  if (f.cnpj) p.set('cnpj', f.cnpj);
  if (f.razao) p.set('razao', f.razao);
  const qs = p.toString();
  return qs ? `/reclamados?${qs}` : '/reclamados';
};

export const ReclamadoList: React.FC = () => {
  const navigate = useNavigate();
  const [form, setForm] = useState<Filtros>(VAZIO);
  const [filtros, setFiltros] = useState<Filtros>(VAZIO);

  const { data, error, isLoading } = useQuery({
    queryKey: ['reclamados', filtros],
    queryFn: () => apiFetch<ReclamadosListResponse>(buildQuery(filtros)),
    retry: false,
  });
  const apiError = error as Error | null;

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFiltros(form);
  };

  const reclamados = data?.reclamados ?? [];

  const handleArquivar = (id: string) => {
    // Would call API to archive
  };

  return (
    <section className="p-6 space-y-4">
      <h1 className="text-2xl font-semibold text-primary">Reclamados</h1>

      <form onSubmit={submit} className="flex flex-wrap items-end gap-4" aria-label="Filtros">
        <label className="text-sm font-medium text-secondary flex flex-col">Tipo
          <select aria-label="Tipo de Reclamado" value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value })}
                  className="w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary">
            <option value="">Todos</option>
            <option value="pf">PF</option>
            <option value="pj">PJ</option>
          </select>
        </label>

        <label className="text-sm font-medium text-secondary flex flex-col">Nome
          <input type="text" value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })}
                 className="w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary" placeholder="Buscar por nome..." />
        </label>

        <label className="text-sm font-medium text-secondary flex flex-col">Razão Social
          <input type="text" value={form.razao} onChange={(e) => setForm({ ...form, razao: e.target.value })}
                 className="w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary" placeholder="Buscar por razão social..." />
        </label>

        <label className="text-sm font-medium text-secondary flex flex-col">CPF
          <input type="text" value={form.cpf} onChange={(e) => setForm({ ...form, cpf: e.target.value })}
                 className="w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary" placeholder="Buscar por CPF..." />
        </label>

        <label className="text-sm font-medium text-secondary flex flex-col">CNPJ
          <input type="text" value={form.cnpj} onChange={(e) => setForm({ ...form, cnpj: e.target.value })}
                 className="w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary" placeholder="Buscar por CNPJ..." />
        </label>

        <button type="submit" className="rounded px-3 py-1.5 text-sm font-medium bg-primary text-on-primary hover:bg-primary/90 transition-colors">
          Filtrar
        </button>
      </form>

      <div className="flex justify-end">
        <ExportButtons entityType="reclamados" rows={reclamados} columns={EXPORT_COLUMNS} disabled={isLoading} />
      </div>

      {apiError && <p role="alert" className="text-error text-sm">Erro ao carregar reclamados (verifique os filtros).</p>}
      {isLoading ? (
        <p>Carregando reclamados...</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse bg-card">
            <thead>
              <tr className="bg-surface border-b">
                <th className="py-2 px-3 text-sm font-semibold text-secondary">Tipo</th>
                <th className="py-2 px-3 text-sm font-semibold text-secondary">Nome/Razão Social</th>
                <th className="py-2 px-3 text-sm font-semibold text-secondary">CPF/CNPJ</th>
                <th className="py-2 px-3 text-sm font-semibold text-secondary">Estado Civil</th>
                <th className="py-2 px-3 text-sm font-semibold text-secondary">Ações</th>
              </tr>
            </thead>
            <tbody>
              {reclamados.map((r) => (
                <tr key={r.id} onClick={() => navigate(`/reclamados/${r.id}`)}
                    className="border-b border-border hover:bg-surface/5 cursor-pointer transition-colors">
                  <td className="py-2 px-3 text-sm font-medium text-secondary">{r.tipo === 'pj' ? 'PJ' : 'PF'}</td>
                  <td className="py-2 px-3 text-sm font-medium text-secondary">
                    {r.tipo === 'pj' ? (r.razao ?? r.nome) : (r.nome ?? '')}
                  </td>
                  <td className="py-2 px-3 text-sm font-medium text-secondary">
                    {r.tipo === 'pj' ? (r.cnpj ?? '') : (r.cpf ?? '')}
                  </td>
                  <td className="py-2 px-3 text-sm font-medium text-secondary">{r.estado_civil ?? '—'}</td>
                  <td className="py-2 px-3 text-sm font-medium text-secondary">
                    <button onClick={(e) => { e.stopPropagation(); navigate(`/reclamados/${r.id}`); }}
                            className="text-primary hover:text-primary/80 transition-colors">Ver</button>
                  </td>
                </tr>
              ))}
              {!isLoading && reclamados.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-4 text-muted text-center">Nenhum reclamado encontrado.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};