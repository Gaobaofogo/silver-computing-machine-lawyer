import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FormProvider, useForm, useWatch } from 'react-hook-form';
import { RadioGroupField } from '../../fields';
import { apiDownload, apiErrorMessage, apiFetch } from '../../lib/api';
import { Button } from '../../ui/Button';
import { Modal } from '../../ui/Modal';
import type { ReclamadoProcessosPorCliente, ReclamadosProcessosPorClienteResponse } from '../../types/api';

interface ProcessosPorClienteDialogProps {
  cliente: { id: string; nome: string };
  onClose: () => void;
  /** Avisado quando a geração do PDF começa (true) e termina sem fechar o diálogo (false). */
  onGeneratingChange?: (generating: boolean) => void;
}

const reclamadoLabel = (r: ReclamadoProcessosPorCliente): string =>
  `${r.nome} · ${r.quantidade_processos} ${r.quantidade_processos === 1 ? 'processo' : 'processos'}`;

const FORM_ID = 'processos-por-cliente-form';

export const ProcessosPorClienteDialog: React.FC<ProcessosPorClienteDialogProps> = ({ cliente, onClose, onGeneratingChange }) => {
  const form = useForm<{ reclamado_id: string }>({ defaultValues: { reclamado_id: '' } });
  const selected = useWatch({ control: form.control, name: 'reclamado_id' }) || null;
  const { data, error, isLoading } = useQuery({
    queryKey: ['processos-por-cliente-reclamados', cliente.id],
    queryFn: () => apiFetch<ReclamadosProcessosPorClienteResponse>(`/reports/processos-por-cliente/${cliente.id}/reclamados`),
  });
  const reclamados = data?.reclamados ?? [];

  const [generating, setGenerating] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const setBusy = (busy: boolean) => {
    setGenerating(busy);
    onGeneratingChange?.(busy);
  };

  const gerar = async ({ reclamado_id: selected }: { reclamado_id: string }) => {
    if (!selected || generating) return;
    setGenerateError(null);
    setBusy(true);
    try {
      await apiDownload(
        `/reports/processos-por-cliente/${cliente.id}?id_reclamado=${encodeURIComponent(selected)}`,
        `processos_por_cliente_${cliente.id}_${selected}.pdf`,
      );
      onGeneratingChange?.(false);
      onClose();
    } catch (err) {
      setGenerateError(apiErrorMessage(err, 'Erro ao gerar relatório de processos por cliente'));
      setBusy(false);
    }
  };

  let body: React.ReactNode;
  if (isLoading) {
    body = <p className="text-sm text-muted">Carregando reclamados...</p>;
  } else if (error) {
    body = <p role="alert" className="text-error text-sm">Erro: {apiErrorMessage(error, 'Erro ao carregar reclamados do cliente')}</p>;
  } else if (reclamados.length === 0) {
    body = <p className="text-sm text-muted">Este cliente não possui processos cadastrados.</p>;
  } else {
    body = (
      <RadioGroupField
        name="reclamado_id"
        id="processos-por-cliente-reclamado"
        label="Escolha o reclamado"
        required
        options={reclamados.map((r) => ({ value: r.reclamado_id, label: reclamadoLabel(r) }))}
      />
    );
  }

  return (
    <Modal
      open
      onClose={onClose}
      closeDisabled={generating}
      title={`Processos por Cliente — ${cliente.nome}`}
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
        <form id={FORM_ID} aria-label="Processos por Cliente" noValidate onSubmit={form.handleSubmit(gerar)}>
          {body}
        </form>
      </FormProvider>
      {generateError && <p role="alert" className="text-error text-sm mt-3">Erro: {generateError}</p>}
    </Modal>
  );
};
