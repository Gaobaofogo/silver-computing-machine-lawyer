import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FormProvider, useForm, useWatch } from 'react-hook-form';
import { Field, SelectField } from '../../fields';
import { apiFetch } from '../../lib/api';
import { Skeleton } from '../../ui/Skeleton';
import { EmptyState } from '../../ui/EmptyState';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { useToast } from '../../ui/Toast';
import { downloadCSV, toCSV, reportFilename } from '../../lib/export';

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
  { value: 'movimentacoes', label: 'Movimentações', endpoint: '/movimentos', pathKey: 'movimentos' },
];

interface FiltroRelatorio {
  entidade: EntityOption['value'];
  data_de: string;
  data_ate: string;
}

const ENTIDADE_OPTIONS = ENTITY_OPTIONS.map(({ value, label }) => ({ value, label }));

export const RelatoriosPage: React.FC = () => {
  const form = useForm<FiltroRelatorio>({ defaultValues: { entidade: 'processos', data_de: '', data_ate: '' } });
  const [entityType, dateFrom, dateTo] = useWatch({ control: form.control, name: ['entidade', 'data_de', 'data_ate'] });
  const [format, setFormat] = useState<'csv' | 'pdf'>('csv');
  const [isGenerating, setIsGenerating] = useState(false);
  const toast = useToast();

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

  useEffect(() => {
    if (apiError) toast.error(`Erro ao carregar dados: ${apiError.message || 'Erro desconhecido'}`);
  }, [apiError, toast]);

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
      toast.success('Relatório gerado.');
    } catch {
      toast.error('Não foi possível gerar o relatório.');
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

      <Card className="p-6">
        <FormProvider {...form}>
        <form noValidate onSubmit={form.handleSubmit(handleGenerate)} className="space-y-4">
          <SelectField name="entidade" id="relatorio-entidade" label="Entidade" options={ENTIDADE_OPTIONS} />

          <div className="flex gap-4">
            <div className="flex-1">
              <Field name="data_de" id="relatorio-data-inicial" label="Data inicial" type="date" />
            </div>
            <div className="flex-1">
              <Field name="data_ate" id="relatorio-data-final" label="Data final" type="date" />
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
                    ? 'bg-primary text-on-primary border-primary'
                    : 'bg-card text-text border-border'
                }`}
              >
                CSV
              </button>
              <button
                type="button"
                onClick={() => setFormat('pdf')}
                className={`flex-1 rounded-md px-3 py-2 text-sm font-medium border ${
                  format === 'pdf'
                    ? 'bg-primary text-on-primary border-primary'
                    : 'bg-card text-text border-border'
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
        </FormProvider>
      </Card>

      {isLoading && (
        <div className="flex items-center justify-center py-8">
          <Skeleton className="w-48 h-8" />
        </div>
      )}

      {!isLoading && rows.length === 0 && !apiError && (
        <div className="text-center py-8">
          <EmptyState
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
