import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import { Area } from '../types/api';
import { ExportButtons } from './ExportButtons';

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

  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const handleProcuracao = async (e: React.MouseEvent, clienteId: string) => {
    e.stopPropagation();
    setDownloadError(null);
    setDownloadingId(clienteId);
    try {
      const response = await fetch(`/reports/procuracao/${clienteId}`, {
        credentials: 'include',
      });
      if (!response.ok) {
        let detail = 'Erro ao gerar procuração por cliente';
        try {
          const body = await response.json();
          if (body?.detail) detail = body.detail;
        } catch {
          // corpo não-JSON — mantém mensagem padrão
        }
        throw new Error(detail);
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `procuracao_por_cliente_${clienteId}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : 'Erro ao gerar procuração por cliente');
    } finally {
      setDownloadingId(null);
    }
  };

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFiltros(form);
  };

  const handleHipossuficiencia = async (e: React.MouseEvent, clienteId: string) => {
    e.stopPropagation();
    setDownloadError(null);
    setDownloadingId(clienteId);
    try {
      const response = await fetch(`/reports/hipossufencia/${clienteId}`, {
        credentials: 'include',
      });
      if (!response.ok) {
        let detail = 'Erro ao gerar declaração de hipossuficiência';
        try {
          const body = await response.json();
          if (body?.detail) detail = body.detail;
        } catch {
          // corpo não-JSON — mantém mensagem padrão
        }
        throw new Error(detail);
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `declaração_hipossuficiencia_${clienteId}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : 'Erro ao gerar declaração de hipossuficiência');
    } finally {
      setDownloadingId(null);
    }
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
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-primary">Clientes</h1>
        <p className="text-sm text-muted">Gestão de clientes do escritório.</p>
      </div>

      <form onSubmit={submit} className="flex flex-wrap items-end gap-4" aria-label="Filtros">
        <label className="text-sm font-medium text-secondary flex flex-col">Nome Completo
          <input type="text" value={form.nome_completo} onChange={(e) => setForm({ ...form, nome_completo: e.target.value })}
                 className="w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary" placeholder="Buscar por nome..." />
        </label>
        <label className="text-sm font-medium text-secondary flex flex-col">CPF
          <input type="text" value={form.cpf} onChange={(e) => setForm({ ...form, cpf: e.target.value })}
                 className="w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary" placeholder="Buscar por CPF..." />
        </label>
        <label className="text-sm font-medium text-secondary flex flex-col">Estado Civil
          <select aria-label="Estado Civil" value={form.estado_civil} onChange={(e) => setForm({ ...form, estado_civil: e.target.value })}
                  className="w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary">
            <option value="">Todos</option>
            <option value="Solteiro">Solteiro</option>
            <option value="Casado">Casado</option>
            <option value="Divorciado">Divorciado</option>
            <option value="Viúvo">Viúvo</option>
            <option value="Separado Judicialmente">Separado Judicialmente</option>
          </select>
        </label>
        <label className="text-sm font-medium text-secondary flex flex-col">Status
          <select aria-label="Status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}
                  className="w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary">
            <option value="">Todos</option>
            <option value="Ativo">Ativo</option>
            <option value="Inativo">Inativo</option>
            <option value="Bloqueado">Bloqueado</option>
          </select>
        </label>
        <label className="text-sm font-medium text-secondary flex flex-col">Área
          <select aria-label="Área" value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value })}
                  className="w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary">
            <option value="">Todas</option>
            {Object.values(Area).map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </label>
        <button type="submit" className="rounded-md px-4 py-2 text-sm font-medium bg-primary text-white hover:bg-primary/90 transition-colors">Filtrar</button>
      </form>

      <div className="flex justify-end">
        <ExportButtons entityType="clientes" rows={exportRows} columns={EXPORT_COLUMNS} disabled={isLoading} />
      </div>

      {downloadError && <p className="text-error text-sm">Erro: {downloadError}</p>}
      {apiError && <p className="text-error text-sm">Erro: {apiError.status ? `HTTP ${apiError.status}` : 'Erro ao carregar clientes'}</p>}

      {isLoading ? (
        <p>Carregando clientes...</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse bg-card">
            <thead>
              <tr className="bg-surface border-b">
                <th className="text-left py-2 px-3 text-sm font-semibold text-secondary">Nome Completo</th>
                <th className="text-left py-2 px-3 text-sm font-semibold text-secondary">CPF</th>
                <th className="text-left py-2 px-3 text-sm font-semibold text-secondary">Estado Civil</th>
                <th className="text-left py-2 px-3 text-sm font-semibold text-secondary">Status</th>
                <th className="text-left py-2 px-3 text-sm font-semibold text-secondary">Ações</th>
              </tr>
            </thead>
            <tbody>
              {clientes.map((c) => (
                <tr key={c.cliente_id} onClick={() => navigate(`/clientes/${c.cliente_id}`)}
                    className="border-b border-border hover:bg-surface cursor-pointer transition-colors">
                  <td className="py-2 px-3">{c.nome_completo}</td>
                  <td className="py-2 px-3">{c.cpf}</td>
                  <td className="py-2 px-3">{c.estado_civil}</td>
                  <td className="py-2 px-3">
                    <span data-testid="status-badge" className={`inline-flex items-center px-2 py-0.5 rounded-full border text-xs font-semibold ${
                      c.status === 'Ativo' ? 'bg-success/10 text-success border-success/30' :
                      c.status === 'Inativo' ? 'bg-surface text-muted border-border' :
                      'bg-error/10 text-error border-error/30'
                    }`}>
                      {c.status}
                    </span>
                  </td>
                  <td className="py-2 px-3">
                    <button onClick={(e) => { e.stopPropagation(); navigate(`/clientes/${c.cliente_id}`); }}
                            className="text-primary hover:text-primary/80 transition-colors">Ver</button>
                    <button onClick={(e) => handleHipossuficiencia(e, c.cliente_id)} disabled={downloadingId !== null}>
                          {downloadingId === c.cliente_id ? 'Gerando...' : 'Declaração de Hipossuficiência'}
                        </button>
                    <button onClick={(e) => handleProcuracao(e, c.cliente_id)} disabled={downloadingId !== null}>
                          {downloadingId === c.cliente_id ? 'Gerando...' : 'Procuração por Cliente'}
                        </button>
                  </td>
                </tr>
              ))}
              {!isLoading && clientes.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-4 text-muted text-center">Nenhum cliente encontrado.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};