import React from 'react';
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
}

const reclamadoLabel = (r: ReclamadoProcessosPorCliente): string =>
  `${r.nome} · ${r.quantidade_processos} ${r.quantidade_processos === 1 ? 'processo' : 'processos'}`;

const FORM_ID = 'processos-por-cliente-form';

export const ProcessosPorClienteDialog: React.FC<ProcessosPorClienteDialogProps> = ({ cliente, onClose }) => {
  const form = useForm<{ reclamado_id: string }>({ defaultValues: { reclamado_id: '' } });
  const selected = useWatch({ control: form.control, name: 'reclamado_id' }) || null;
  const { data, error, isLoading } = useQuery({
    queryKey: ['processos-por-cliente-reclamados', cliente.id],
    queryFn: () => apiFetch<ReclamadosProcessosPorClienteResponse>(`/reports/processos-por-cliente/${cliente.id}/reclamados`),
  });
  const reclamados = data?.reclamados ?? [];

  const gerar = async ({ reclamado_id: selected }: { reclamado_id: string }) => {
    if (!selected) return;
    await apiDownload(
      `/reports/processos-por-cliente/${cliente.id}?id_reclamado=${encodeURIComponent(selected)}`,
      `processos_por_cliente_${cliente.id}_${selected}.pdf`,
    );
    onClose();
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
      title={`Processos por Cliente — ${cliente.nome}`}
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
          <Button type="submit" form={FORM_ID} variant="primary" disabled={selected === null}>Gerar</Button>
        </>
      }
    >
      <FormProvider {...form}>
        <form id={FORM_ID} aria-label="Processos por Cliente" noValidate onSubmit={form.handleSubmit(gerar)}>
          {body}
        </form>
      </FormProvider>
    </Modal>
  );
};
