import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FormProvider, useForm, useWatch } from 'react-hook-form';
import { RadioGroupField } from '../../fields';
import { apiDownload, apiErrorMessage, apiFetch } from '../../lib/api';
import { Button } from '../../ui/Button';
import { Modal } from '../../ui/Modal';

/** Cliente para o qual um diálogo de relatório está aberto. */
export interface ClienteRef {
  id: string;
  nome: string;
}

export interface ClienteReportDialogProps {
  cliente: ClienteRef;
  onClose: () => void;
  /** Avisado quando a geração do PDF começa (true) e termina sem fechar o diálogo (false). */
  onGeneratingChange?: (generating: boolean) => void;
}

interface RadioOption {
  value: string;
  label: string;
}

/** O que muda de um relatório "escolha uma opção e baixe" para outro. */
export interface ClienteReportDialogConfig<TResponse> {
  /** Nome do relatório: título do diálogo (com o cliente) e nome acessível do formulário. */
  reportName: string;
  formId: string;
  queryKey: (clienteId: string) => readonly unknown[];
  optionsPath: (clienteId: string) => string;
  toOptions: (data: TResponse) => RadioOption[];
  field: { name: string; id: string; label: string };
  texts: { loading: string; loadError: string; empty: string; generateError: string };
  downloadPath: (clienteId: string, optionId: string) => string;
  fallbackFilename: (clienteId: string, optionId: string) => string;
}

interface ClienteReportDialogFullProps<TResponse> extends ClienteReportDialogProps {
  config: ClienteReportDialogConfig<TResponse>;
}

/** Diálogo que carrega opções do cliente, deixa escolher uma e baixa o PDF do relatório. */
export function ClienteReportDialog<TResponse>({ cliente, onClose, onGeneratingChange, config }: ClienteReportDialogFullProps<TResponse>) {
  const { field, texts } = config;
  const form = useForm<Record<string, string>>({ defaultValues: { [field.name]: '' } });
  const selected = useWatch({ control: form.control, name: field.name }) || null;
  const { data, error, isLoading } = useQuery({
    queryKey: config.queryKey(cliente.id),
    queryFn: () => apiFetch<TResponse>(config.optionsPath(cliente.id)),
  });
  const options = data ? config.toOptions(data) : [];

  const [generating, setGenerating] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const setBusy = (busy: boolean) => {
    setGenerating(busy);
    onGeneratingChange?.(busy);
  };

  const gerar = async (values: Record<string, string>) => {
    const optionId = values[field.name];
    if (!optionId || generating) return;
    setGenerateError(null);
    setBusy(true);
    try {
      await apiDownload(config.downloadPath(cliente.id, optionId), config.fallbackFilename(cliente.id, optionId));
      onGeneratingChange?.(false);
      onClose();
    } catch (err) {
      setGenerateError(apiErrorMessage(err, texts.generateError));
      setBusy(false);
    }
  };

  let body: React.ReactNode;
  if (isLoading) {
    body = <p className="text-sm text-muted">{texts.loading}</p>;
  } else if (error) {
    body = <p role="alert" className="text-error text-sm">Erro: {apiErrorMessage(error, texts.loadError)}</p>;
  } else if (options.length === 0) {
    body = <p className="text-sm text-muted">{texts.empty}</p>;
  } else {
    body = <RadioGroupField name={field.name} id={field.id} label={field.label} required options={options} />;
  }

  return (
    <Modal
      open
      onClose={onClose}
      closeDisabled={generating}
      title={`${config.reportName} — ${cliente.nome}`}
      footer={
        <>
          <Button type="button" variant="outline" disabled={generating} onClick={onClose}>Cancelar</Button>
          <Button type="submit" form={config.formId} variant="primary" disabled={selected === null || generating} aria-busy={generating}>
            {generating ? 'Gerando...' : 'Gerar'}
          </Button>
        </>
      }
    >
      <FormProvider {...form}>
        <form id={config.formId} aria-label={config.reportName} noValidate onSubmit={form.handleSubmit(gerar)}>
          {body}
        </form>
      </FormProvider>
      {generateError && <p role="alert" className="text-error text-sm mt-3">Erro: {generateError}</p>}
    </Modal>
  );
}
