import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { apiDownload, apiErrorMessage, apiFetch } from '../lib/api';
import { Area } from '../types/api';
import { ContratoPorClienteDialog } from './ContratoPorClienteDialog';
import { ExportButtons } from './ExportButtons';
import { Button } from './ui/Button';
import { Input } from './ui/Input';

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

type ReportKind = 'hipossuficiencia' | 'procuracao';

// Relatórios PDF por cliente. O nome do arquivo vem do Content-Disposition do
// backend; fallbackName só é usado se o header faltar.
const REPORTS: Record<ReportKind, {
  label: string;
  path: (id: string) => string;
  fallbackName: (id: string) => string;
  errorMessage: string;
}> = {
  hipossuficiencia: {
    label: 'Declaração de Hipossuficiência',
    path: (id) => `/reports/hipossufencia/${id}`,
    fallbackName: (id) => `declaracao_hipossufencia_${id}.pdf`,
    errorMessage: 'Erro ao gerar declaração de hipossuficiência',
  },
  procuracao: {
    label: 'Procuração por Cliente',
    path: (id) => `/reports/procuracao/${id}`,
    fallbackName: (id) => `procuracao_por_cliente_${id}.pdf`,
    errorMessage: 'Erro ao gerar procuração por cliente',
  },
};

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

  // Qual relatório está sendo gerado agora (cliente + tipo); um por vez.
  const [downloading, setDownloading] = useState<{ clienteId: string; report: ReportKind } | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  // Cliente cujo diálogo "Contrato por Cliente" está aberto.
  const [contratoCliente, setContratoCliente] = useState<{ id: string; nome: string } | null>(null);
  // Contrato do cliente aberto no diálogo está sendo gerado agora.
  const [contratoGerando, setContratoGerando] = useState(false);
  const reportBusy = downloading !== null || contratoGerando;

  const handleReport = async (e: React.MouseEvent, clienteId: string, report: ReportKind) => {
    e.stopPropagation();
    const { path, fallbackName, errorMessage } = REPORTS[report];
    setDownloadError(null);
    setDownloading({ clienteId, report });
    try {
      await apiDownload(path(clienteId), fallbackName(clienteId));
    } catch (err) {
      setDownloadError(apiErrorMessage(err, errorMessage));
    } finally {
      setDownloading(null);
    }
  };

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
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-primary">Clientes</h1>
        <p className="text-sm text-muted">Gestão de clientes do escritório.</p>
      </div>

      <form onSubmit={submit} className="flex flex-wrap items-end gap-4" aria-label="Filtros">
        <Input id="nome-completo" label="Nome Completo" placeholder="Buscar por nome..." value={form.nome_completo} onChange={(e) => setForm({ ...form, nome_completo: e.target.value })} />
        <Input id="cpf" label="CPF" placeholder="Buscar por CPF..." value={form.cpf} onChange={(e) => setForm({ ...form, cpf: e.target.value })} />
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
        <Button type="submit" variant="primary">Filtrar</Button>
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
                    <Button variant="ghost" onClick={(e) => { e.stopPropagation(); navigate(`/clientes/${c.cliente_id}`); }}
>Ver</Button>
                    {(Object.keys(REPORTS) as ReportKind[]).map((report) => {
                      const busy = downloading?.clienteId === c.cliente_id && downloading?.report === report;
                      return (
                        <Button
                          key={report}
                          variant="secondary"
                          aria-label={`Gerar ${REPORTS[report].label} para ${c.nome_completo}`}
                          aria-busy={busy}
                          onClick={(e) => handleReport(e, c.cliente_id, report)}
                          disabled={reportBusy}
                        >
                          {busy ? 'Gerando...' : REPORTS[report].label}
                        </Button>
                      );
                    })}
                    {(() => {
                      const busy = contratoGerando && contratoCliente?.id === c.cliente_id;
                      return (
                        <Button
                          variant="secondary"
                          aria-label={`Gerar Contrato por Cliente para ${c.nome_completo}`}
                          aria-busy={busy}
                          onClick={(e) => { e.stopPropagation(); setContratoCliente({ id: c.cliente_id, nome: c.nome_completo }); }}
                          disabled={reportBusy}
                        >
                          {busy ? 'Gerando...' : 'Contrato por Cliente'}
                        </Button>
                      );
                    })()}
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

      {contratoCliente && (
        <ContratoPorClienteDialog
          cliente={contratoCliente}
          onClose={() => setContratoCliente(null)}
          onGeneratingChange={setContratoGerando}
        />
      )}
    </section>
  );
};