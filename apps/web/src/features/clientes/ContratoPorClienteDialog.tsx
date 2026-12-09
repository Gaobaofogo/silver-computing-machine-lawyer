import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FormProvider, useForm, useWatch } from 'react-hook-form';
import { RadioGroupField } from '../../fields';
import { apiDownload, apiErrorMessage, apiFetch } from '../../lib/api';
import { Button } from '../../ui/Button';
import { Modal } from '../../ui/Modal';
import type { ProcessoContrato, ProcessosContratoResponse } from '../../types/api';

interface ContratoPorClienteDialogProps {
  cliente: { id: string; nome: string };
  onClose: () => void;
  /** Avisado quando a geração do PDF começa (true) e termina sem fechar o diálogo (false). */
  onGeneratingChange?: (generating: boolean) => void;
}

// "2026-03-15" (ou ISO com hora) → "15/03/2026", sem passar por Date (evita fuso).
const formatDate = (iso: string): string => {
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
};

const processoLabel = (p: ProcessoContrato): string => {
  const parts = [`${p.reclamado_nome} · ${p.area} · ${p.rito}`];
  if (p.numero_processo) parts.push(`nº ${p.numero_processo}`);
  if (p.data_autua) parts.push(`autuado em ${formatDate(p.data_autua)}`);
  return parts.join(' ');
};

const FORM_ID = 'contrato-por-cliente-form';

export const ContratoPorClienteDialog: React.FC<ContratoPorClienteDialogProps> = ({ cliente, onClose, onGeneratingChange }) => {
  const form = useForm<{ processo_id: string }>({ defaultValues: { processo_id: '' } });
  const selected = useWatch({ control: form.control, name: 'processo_id' }) || null;
  const { data, error, isLoading } = useQuery({
    queryKey: ['contrato-processos', cliente.id],
    queryFn: () => apiFetch<ProcessosContratoResponse>(`/reports/contrato/${cliente.id}/processos`),
  });
  const processos = data?.processos ?? [];

  const [generating, setGenerating] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const setBusy = (busy: boolean) => {
    setGenerating(busy);
    onGeneratingChange?.(busy);
  };

  const gerar = async ({ processo_id: selected }: { processo_id: string }) => {
    if (!selected || generating) return;
    setGenerateError(null);
    setBusy(true);
    try {
      await apiDownload(
        `/reports/contrato/${cliente.id}?id_processo=${encodeURIComponent(selected)}`,
        `contrato_por_cliente_${cliente.id}_${selected}.pdf`,
      );
      onGeneratingChange?.(false);
      onClose();
    } catch (err) {
      setGenerateError(apiErrorMessage(err, 'Erro ao gerar contrato por cliente'));
      setBusy(false);
    }
  };

  let body: React.ReactNode;
  if (isLoading) {
    body = <p className="text-sm text-muted">Carregando processos...</p>;
  } else if (error) {
    body = <p role="alert" className="text-error text-sm">Erro: {apiErrorMessage(error, 'Erro ao carregar processos do cliente')}</p>;
  } else if (processos.length === 0) {
    body = <p className="text-sm text-muted">Este cliente não possui processos cadastrados.</p>;
  } else {
    body = (
      <RadioGroupField
        name="processo_id"
        id="contrato-processo"
        label="Escolha o processo"
        required
        options={processos.map((p) => ({ value: p.processo_id, label: processoLabel(p) }))}
      />
    );
  }

  return (
    <Modal
      open
      onClose={onClose}
      closeDisabled={generating}
      title={`Contrato por Cliente — ${cliente.nome}`}
      footer={
        <>
          <Button type="button" variant="outline" disabled={generating} onClick={onClose}>Cancelar</Button>
          <Button type="submit" form={FORM_ID} variant="primary" disabled={selected === null || generating} aria-busy={generating}>
            {generating ? 'Gerando...' : 'Gerar'}
          </Button>
        </>
      }
    >
      <FormProvider {...form}>
        <form id={FORM_ID} aria-label="Contrato por Cliente" noValidate onSubmit={form.handleSubmit(gerar)}>
          {body}
        </form>
      </FormProvider>
      {generateError && <p role="alert" className="text-error text-sm mt-3">Erro: {generateError}</p>}
    </Modal>
  );
};
