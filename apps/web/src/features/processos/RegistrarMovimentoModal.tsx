/**
 * RegistrarMovimentoModal — registra um Movimento no Processo aberto.
 * Ao salvar, invalida as consultas de `['movimentos']` (linha do tempo e lista).
 */
import React from 'react';
import { FormProvider, useForm } from 'react-hook-form';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiErrorMessage, apiFetch } from '../../lib/api';
import { Field, TextareaField, minLength } from '../../fields';
import { Button } from '../../ui/Button';
import { Modal } from '../../ui/Modal';
import { useToast } from '../../ui/Toast';

interface MovimentoForm {
  data_movimento: string;
  tipo: string;
  descricao: string;
}

const MOV_FORM_ID = 'registrar-movimento-form';
const hoje = () => new Date().toISOString().slice(0, 10);

export const RegistrarMovimentoModal: React.FC<{ processoId: string; onClose: () => void }> = ({ processoId, onClose }) => {
  const toast = useToast();
  const qc = useQueryClient();
  const form = useForm<MovimentoForm>({ defaultValues: { data_movimento: hoje(), tipo: '', descricao: '' } });

  const registrar = useMutation({
    mutationFn: (body: Record<string, string>) =>
      apiFetch('/movimentos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
    onSuccess: async () => {
      // Linha do tempo do Processo e a lista paginada de Movimentações (useEntityList).
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['movimentos'] }),
        qc.invalidateQueries({ queryKey: ['entity-list', '/movimentos'] }),
        // Um movimento pode mudar o status do Processo (status_novo).
        qc.invalidateQueries({ queryKey: ['entity-list', '/processos'] }),
      ]);
      toast.success('Movimento registrado.');
      onClose();
    },
    onError: (err) => toast.error(apiErrorMessage(err, 'Erro ao registrar movimento.')),
  });
  const pending = registrar.isPending;

  const submit = (v: MovimentoForm) => {
    if (pending) return;
    registrar.mutate({
      processo_id: processoId,
      data_movimento: v.data_movimento,
      tipo: v.tipo.trim(),
      ...(v.descricao.trim() ? { descricao: v.descricao.trim() } : {}),
    });
  };

  return (
    <Modal
      open
      onClose={onClose}
      closeDisabled={pending}
      title="Registrar movimento"
      footer={
        <>
          <Button type="button" variant="outline" disabled={pending} onClick={onClose}>Cancelar</Button>
          <Button type="submit" form={MOV_FORM_ID} variant="primary" disabled={pending} aria-busy={pending}>
            {pending ? 'Salvando…' : 'Salvar'}
          </Button>
        </>
      }
    >
      <FormProvider {...form}>
        <form id={MOV_FORM_ID} aria-label="Registrar movimento" noValidate onSubmit={form.handleSubmit(submit)}
              className="space-y-3">
          <Field name="data_movimento" id="movimento-data" label="Data" type="date" required />
          <Field name="tipo" id="movimento-tipo" label="Tipo" required maxLength={50}
                 rules={{ minLength: minLength('Tipo', 2) }} />
          <TextareaField name="descricao" id="movimento-descricao" label="Descrição" rows={3}
                         maxLength={2000} rules={{ minLength: minLength('Descrição', 2) }} />
        </form>
      </FormProvider>
    </Modal>
  );
};
