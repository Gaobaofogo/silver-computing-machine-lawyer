import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import { ExportButtons } from './ExportButtons';

interface ReclamadoListItem {
  id: string;
  tipo: 'pf' | 'pj';
  cpf?: string | null;
  cnpj?: string | null;
  razao?: string | null;
  nome?: string | null;
  estado_civil?: string | null;
}

interface ReclamadosListResponse {
  status: string;
  reclamados: ReclamadoListItem[];
}

interface Filtros {
  tipo: string;
  nome: string;
  razao: string;
  cpf: string;
  cnpj: string;
}

const VAZIO: Filtros = { tipo: '', nome: '', razao: '', cpf: '', cnpj: '' };
const EXPORT_COLUMNS = ['tipo', 'nome', 'razao', 'cpf', 'cnpj'];

const buildQuery = (f: Filtros) => {
  const p = new URLSearchParams();
  if (f.tipo) p.set('tipo', f.tipo);
  if (f.nome) p.set('nome', f.nome);
  if (f.razao) p.set('razao', f.razao);
  if (f.cpf) p.set('cpf', f.cpf);
  if (f.cnpj) p.set('cnpj', f.cnpj);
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

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFiltros(form);
  };

  const reclamados = data?.reclamados ?? [];
  const exportRows = reclamados.map((r) => ({
    tipo: r.tipo,
    nome: r.nome ?? '',
    razao: r.razao ?? '',
    cpf: r.cpf ?? '',
    cnpj: r.cnpj ?? '',
  }));
  const apiError = error as (Error & { status?: number }) | null;

  return (
    <section className="p-6 space-y-4">
      <h1 className="text-2xl font-bold text-blue-900">Reclamados</h1>

      <form onSubmit={submit} className="flex flex-wrap items-end gap-3" aria-label="Filtros">
        <label className="text-xs font-semibold text-slate-700 flex flex-col">Tipo
          <select aria-label="Tipo de Reclamado" value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value })}
                  className="border rounded px-2 py-1">
            <option value="">Todos</option>
            <option value="pf">PF</option>
            <option value="pj">PJ</option>
          </select>
        </label>
        <label className="text-xs font-semibold text-slate-700 flex flex-col">Nome
          <input type="text" value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })}
                 className="border rounded px-2 py-1" placeholder="Buscar por nome..." />
        </label>
        <label className="text-xs font-semibold text-slate-700 flex flex-col">Razão Social
          <input type="text" value={form.razao} onChange={(e) => setForm({ ...form, razao: e.target.value })}
                 className="border rounded px-2 py-1" placeholder="Buscar por razão social..." />
        </label>
        <label className="text-xs font-semibold text-slate-700 flex flex-col">CPF
          <input type="text" value={form.cpf} onChange={(e) => setForm({ ...form, cpf: e.target.value })}
                 className="border rounded px-2 py-1" placeholder="Buscar por CPF..." />
        </label>
        <label className="text-xs font-semibold text-slate-700 flex flex-col">CNPJ
          <input type="text" value={form.cnpj} onChange={(e) => setForm({ ...form, cnpj: e.target.value })}
                 className="border rounded px-2 py-1" placeholder="Buscar por CNPJ..." />
        </label>
        <button type="submit" className="bg-blue-600 text-white px-4 py-1 rounded text-sm">Filtrar</button>
      </form>

      <div className="flex justify-end">
        <ExportButtons entityType="reclamados" rows={exportRows} columns={EXPORT_COLUMNS} disabled={isLoading} />
      </div>

      {apiError && <p className="text-red-600 text-sm">Erro: {apiError.status ? `HTTP ${apiError.status}` : 'Erro ao carregar reclamados'}</p>}

      {isLoading ? (
        <p>Carregando reclamados...</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse bg-white">
            <thead>
              <tr className="bg-slate-100 border-b">
                <th className="text-left py-2 px-3">Tipo</th>
                <th className="text-left py-2 px-3">Nome/Razão Social</th>
                <th className="text-left py-2 px-3">CPF/CNPJ</th>
                <th className="text-left py-2 px-3">Estado Civil</th>
                <th className="text-left py-2 px-3">Ações</th>
              </tr>
            </thead>
            <tbody>
              {reclamados.map((r) => (
                <tr key={r.id} onClick={() => navigate(`/reclamados/${r.id}`)}
                    className="border-b border-slate-100 hover:bg-slate-50 cursor-pointer">
                  <td className="py-2 px-3">{r.tipo === 'pj' ? 'PJ' : 'PF'}</td>
                  <td className="py-2 px-3">{r.tipo === 'pj' ? (r.razao ?? r.nome) : (r.nome ?? '')}</td>
                  <td className="py-2 px-3">{r.tipo === 'pj' ? (r.cnpj ?? '') : (r.cpf ?? '')}</td>
                  <td className="py-2 px-3">{r.estado_civil ?? '—'}</td>
                  <td className="py-2 px-3">
                    <button onClick={(e) => { e.stopPropagation(); navigate(`/reclamados/${r.id}`); }}
                            className="text-blue-600 hover:text-blue-800">Ver</button>
                  </td>
                </tr>
              ))}
              {!isLoading && reclamados.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-4 text-slate-500 text-center">Nenhum reclamado encontrado.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
