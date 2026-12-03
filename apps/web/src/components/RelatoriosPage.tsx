import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import { ExportButtons } from './ExportButtons';
import { Skeleton } from './ui/Skeleton';
import { EmptyState } from './ui/EmptyState';
import { Input } from './ui/Input';
import { Button } from './ui/Button';
import { downloadCSV, toCSV, reportFilename } from '../lib/export';

export interface EntityOption {
  value: 'processos' | 'clientes' | 'reclamados' | 'movimentacoes';
  label: string;
  endpoint: string;
  pathKey: string;
}

const ENTITY_OPTIONS: EntityOption[] = [
  { value: 'processos', label: 'Processos', endpoint: '/processos', pathKey: 'processos' },
  { value: 'clientes', label: 'Clientes', endpoint: '/clientes', pathKey: 'clientes' },
  { value: 'reclamados', label: 'Reclamados', endpoint: '/reclamados', pathKey: 'reclamados' },
  { value: 'movimentacoes', label: 'Movimentações', endpoint: '/movimentacoes', pathKey: 'movimentacoes' },
];

export const RelatoriosPage: React.FC = () => {
  const [entityType, setEntityType] = useState<EntityOption['value']>('processos');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [format, setFormat] = useState<'csv' | 'pdf'>('csv');
  const [isGenerating, setIsGenerating] = useState(false);

  const entity = ENTITY_OPTIONS.find((e) => e.value === entityType)!;

  // Fetch data for selected entity to feed the export (tenant-isolated via API cookie)
  const { data: rowsRaw, error, isLoading } = useQuery({
    queryKey: ['relatorio', entityType, dateFrom, dateTo],
    queryFn: async () => {
      const p = new URLSearchParams();
      if (dateFrom) p.set('data_de', dateFrom);
      if (dateTo) p.set('data_ate', dateTo);
      const qs = p.toString();
      const path = qs ? `${entity.endpoint}?${qs}` : entity.endpoint;
      const body = (await apiFetch<{ [key: string]: any[] }>(path));
      return body[entity.pathKey] ?? [];
    },
    enabled: true,
    retry: false,
  });

  const rows = rowsRaw ?? [];
  const apiError = error as (Error & { status?: number }) | null;

  const columns = entityType === 'processos'
    ? ['numero_processo', 'id_area', 'id_rito', 'data_autuacao', 'valor_causa', 'status']
    : entityType === 'clientes'
    ? ['nome_completo', 'cpf', 'estado_civil', 'status', 'area']
    : entityType === 'reclamados'
    ? ['tipo', 'nome', 'razao', 'cpf', 'cnpj']
    : ['descricao', 'data_movimento', 'tipo', 'usuario'];

  const handleGenerate = () => {
    setIsGenerating(true);
    try {
      if (format === 'csv') {
        const csv = toCSV(rows, columns);
        if (csv) downloadCSV(reportFilename(entityType, 'csv'), csv);
      } else {
        printReport();
      }
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <section className="p-6 max-w-xl mx-auto space-y-6">
      <h1 className="text-2xl font-bold text-primary">Relatórios</h1>
      <p className="text-muted">
        Escolha a entidade, período e formato para gerar o relatório. Os dados respeitam o
        isolamento do escritório vinculado (ADR-0008).
      </p>

      {apiError && <p role="alert" className="text-error text-sm p-2 bg-error/50 border border-error/25 rounded">
        Erro ao carregar dados: {apiError.message || 'Erro desconhecido'}
      </p>}

      <Card className="p-6 rounded-lg bg-white shadow-sm border border-border">
        <form onSubmit={(e) => { e.preventDefault(); handleGenerate(); }} className="space-y-4">
          <div>
            <label htmlFor="relatorio-entidade" className="block text-sm font-medium mb-2">Entidade</label>
            <select
              id="relatorio-entidade"
              value={entityType}
              onChange={(e) => setEntityType(e.target.value as EntityOption['value'])}
              className="w-full rounded border border-border px-3 py-2 text-sm"
            >
              {ENTITY_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>

          <div className="flex gap-4">
            <div className="flex-1">
              <label htmlFor="relatorio-data-inicial" className="block text-sm font-medium mb-2">Data inicial</label>
              <input
                id="relatorio-data-inicial"
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="w-full rounded border border-border px-3 py-2 text-sm"
              />
            </div>
            <div className="flex-1">
              <label htmlFor="relatorio-data-final" className="block text-sm font-medium mb-2">Data final</label>
              <input
                id="relatorio-data-final"
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="w-full rounded border border-border px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium mb-2">Formato</label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setFormat('csv')}
                className={`flex-1 rounded-md px-3 py-2 text-sm font-medium border ${
                  format === 'csv'
                    ? 'bg-primary text-white border-primary'
                    : 'bg-white text-text border-border'
                }`}
              >
                CSV
              </button>
              <button
                type="button"
                onClick={() => setFormat('pdf')}
                className={`flex-1 rounded-md px-3 py-2 text-sm font-medium border ${
                  format === 'pdf'
                    ? 'bg-primary text-white border-primary'
                    : 'bg-white text-text border-border'
                }`}
              >
                PDF
              </button>
            </div>
          </div>

          <Button type="submit" disabled={isGenerating || rows.length === 0} className="w-full">
            {isGenerating ? 'Gerando...' : 'Gerar Relatório'}
          </Button>
        </form>
      </Card>

      {isLoading && (
        <div className="flex items-center justify-center py-8">
          <Skeleton data-testid="skeleton-loader" className="w-48 h-8" />
        </div>
      )}

      {!isLoading && rows.length === 0 && !apiError && (
        <div className="text-center py-8">
          <EmptyState
            data-testid="empty-state-export"
            title="Nenhum dado para exportar"
            description="Tente ajustar o período ou a entidade selecionada"
            actionLabel="Gerar novo relatório"
          />
        </div>
      )}
    </section>
  );
};

export default RelatoriosPage;

function printReport(): void {
  window.print();
}

interface CardProps {
  className?: string;
  children?: React.ReactNode;
}

function Card({ className = '', children = '' }: CardProps) {
  return (
    <div className={`bg-card rounded-lg shadow-sm border border-border p-6 ${className}`}>{children}</div>
  );
}