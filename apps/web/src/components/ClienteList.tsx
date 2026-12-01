import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import { Area } from '../types/api';
import { ExportButtons } from './ExportButtons';

interface ClienteListItem {
  id: string;
  nome_completo: string;
  cpf: string;
  estado_civil: string;
  status: string;
  area?: string;
}

interface ClientesListResponse {
  status: string;
  clientes: ClienteListItem[];
}

interface Filtros {
  nome_completo: string;
  cpf: string;
  estado_civil: string;
  status: string;
  area: string;
}

const VAZIO: Filtros = { nome_completo: '', cpf: '', estado_civil: '', status: '', area: '' };
const EXPORT_COLUMNS = ['nome_completo', 'cpf', 'estado_civil', 'status', 'area'];

const buildQuery = (f: Filtros) => {
  const p = new URLSearchParams();
  if (f.nome_completo) p.set('nome_completo', f.nome_completo);
  if (f.cpf) p.set('cpf', f.cpf);
  if (f.estado_civil) p.set('estado_civil', f.estado_civil);
  if (f.status) p.set('status', f.status);
  if (f.area) p.set('area', f.area);
  const qs = p.toString();
  return qs ? `/clientes?${qs}` : '/clientes';
};

export const ClienteList: React.FC = () => {
  const navigate = useNavigate();
  const [form, setForm] = useState<Filtros>(VAZIO);
  const [filtros, setFiltros] = useState<Filtros>(VAZIO);

  const { data, error, isLoading } = useQuery({
    queryKey: ['clientes', filtros],
    queryFn: () => apiFetch<ClientesListResponse>(buildQuery(filtros)),
    retry: false,
  });

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFiltros(form);
  };

  const clientes = data?.clientes ?? [];
  const exportRows = clientes.map((c) => ({
    nome_completo: c.nome_completo,
    cpf: c.cpf,
    estado_civil: c.estado_civil,
    status: c.status,
    area: c.area ?? '',
  }));
  const apiError = error as (Error & { status?: number }) | null;

  return (
    <section className="p-6 space-y-4">
      <h1 className="text-2xl font-bold text-blue-900">Clientes</h1>

      <form onSubmit={submit} className="flex flex-wrap items-end gap-3" aria-label="Filtros">
        <label className="text-xs font-semibold text-slate-700 flex flex-col">Nome Completo
          <input type="text" value={form.nome_completo} onChange={(e) => setForm({ ...form, nome_completo: e.target.value })}
                 className="border rounded px-2 py-1" placeholder="Buscar por nome..." />
        </label>
        <label className="text-xs font-semibold text-slate-700 flex flex-col">CPF
          <input type="text" value={form.cpf} onChange={(e) => setForm({ ...form, cpf: e.target.value })}
                 className="border rounded px-2 py-1" placeholder="Buscar por CPF..." />
        </label>
        <label className="text-xs font-semibold text-slate-700 flex flex-col">Estado Civil
          <select aria-label="Estado Civil" value={form.estado_civil} onChange={(e) => setForm({ ...form, estado_civil: e.target.value })}
                  className="border rounded px-2 py-1">
            <option value="">Todos</option>
            <option value="Solteiro">Solteiro</option>
            <option value="Casado">Casado</option>
            <option value="Divorciado">Divorciado</option>
            <option value="Viúvo">Viúvo</option>
            <option value="Separado Judicialmente">Separado Judicialmente</option>
          </select>
        </label>
        <label className="text-xs font-semibold text-slate-700 flex flex-col">Status
          <select aria-label="Status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}
                  className="border rounded px-2 py-1">
            <option value="">Todos</option>
            <option value="Ativo">Ativo</option>
            <option value="Inativo">Inativo</option>
            <option value="Bloqueado">Bloqueado</option>
          </select>
        </label>
        <label className="text-xs font-semibold text-slate-700 flex flex-col">Área
          <select aria-label="Área" value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value })}
                  className="border rounded px-2 py-1">
            <option value="">Todas</option>
            {Object.values(Area).map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </label>
        <button type="submit" className="bg-blue-600 text-white px-4 py-1 rounded text-sm">Filtrar</button>
      </form>

      <div className="flex justify-end">
        <ExportButtons entityType="clientes" rows={exportRows} columns={EXPORT_COLUMNS} disabled={isLoading} />
      </div>

      {apiError && <p className="text-red-600 text-sm">Erro: {apiError.status ? `HTTP ${apiError.status}` : 'Erro ao carregar clientes'}</p>}

      {isLoading ? (
        <p>Carregando clientes...</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse bg-white">
            <thead>
              <tr className="bg-slate-100 border-b">
                <th className="text-left py-2 px-3">Nome Completo</th>
                <th className="text-left py-2 px-3">CPF</th>
                <th className="text-left py-2 px-3">Estado Civil</th>
                <th className="text-left py-2 px-3">Status</th>
                <th className="text-left py-2 px-3">Ações</th>
              </tr>
            </thead>
            <tbody>
              {clientes.map((c) => (
                <tr key={c.id} onClick={() => navigate(`/clientes/${c.id}`)}
                    className="border-b border-slate-100 hover:bg-slate-50 cursor-pointer">
                  <td className="py-2 px-3">{c.nome_completo}</td>
                  <td className="py-2 px-3">{c.cpf}</td>
                  <td className="py-2 px-3">{c.estado_civil}</td>
                  <td className="py-2 px-3">
                    <span data-testid="status-badge" className={`inline-flex items-center px-2 py-0.5 rounded-full border text-xs font-semibold ${
                      c.status === 'Ativo' ? 'bg-emerald-100 text-emerald-900 border-emerald-400' :
                      c.status === 'Inativo' ? 'bg-zinc-100 text-zinc-800 border-zinc-300' :
                      'bg-rose-100 text-rose-900 border-rose-400'
                    }`}>
                      {c.status}
                    </span>
                  </td>
                  <td className="py-2 px-3">
                    <button onClick={(e) => { e.stopPropagation(); navigate(`/clientes/${c.id}`); }}
                            className="text-blue-600 hover:text-blue-800">Ver</button>
                  </td>
                </tr>
              ))}
              {!isLoading && clientes.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-4 text-slate-500 text-center">Nenhum cliente encontrado.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};