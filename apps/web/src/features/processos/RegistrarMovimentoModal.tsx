/**
 * RegistrarMovimentoModal — registra um Movimento no Processo aberto.
 * O Tipo é escolhido entre os permitidos pela máquina de estados a partir do
 * status atual, e o POST leva `status_anterior`/`status_novo` (GLOSSARY 6.2.2).
 * Ao salvar, invalida as consultas de `['movimentos']` (linha do tempo e lista)
 * e a do Processo aberto (badge de Status).
 */
import React from 'react';
import { FormProvider, useForm } from 'react-hook-form';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiErrorMessage, apiFetch } from '../../lib/api';
import { Field, SelectField, TextareaField, controlClass, minLength } from '../../fields';
import { Button } from '../../ui/Button';
import { Modal } from '../../ui/Modal';
import { useToast } from '../../ui/Toast';
import { processoStatusLabel, tiposMovimento } from './processoStatus';

interface MovimentoForm {
  data_movimento: string;
  tipo: string;
  descricao: string;
}

const MOV_FORM_ID = 'registrar-movimento-form';
const hoje = () => new Date().toISOString().slice(0, 10);

export const RegistrarMovimentoModal: React.FC<{
  processoId: string;
  /** StatusProcesso atual, como a API envia. */
  status: string;
  /** Advogado ou admin: libera os Tipos `somenteAdvogado` (arquivamento). */
  podeArquivar: boolean;
  onClose: () => void;
}> = ({ processoId, status, podeArquivar, onClose }) => {
  const toast = useToast();
  const qc = useQueryClient();
  const form = useForm<MovimentoForm>({ defaultValues: { data_movimento: hoje(), tipo: '', descricao: '' } });
  const opcoes = tiposMovimento(status, podeArquivar);
  const tipoEscolhido = opcoes.find((o) => o.tipo === form.watch('tipo'));
  // Sem Tipo possível: ou o status não admite movimento algum, ou só o papel impede.
  const semOpcoes = opcoes.length === 0
    ? (tiposMovimento(status, true).length === 0
      ? 'Processo arquivado não aceita novos movimentos.'
      : 'Somente advogado ou admin pode arquivar o processo.')
    : null;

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
        qc.invalidateQueries({ queryKey: ['processo', processoId] }),
      ]);
      toast.success('Movimento registrado.');
      onClose();
    },
    onError: (err) => toast.error(apiErrorMessage(err, 'Erro ao registrar movimento.')),
  });
  const pending = registrar.isPending;

  const submit = (v: MovimentoForm) => {
    const escolhido = opcoes.find((o) => o.tipo === v.tipo);
    if (pending || !escolhido) return;
    registrar.mutate({
      processo_id: processoId,
      data_movimento: v.data_movimento,
      tipo: escolhido.tipo,
      ...(v.descricao.trim() ? { descricao: v.descricao.trim() } : {}),
      status_anterior: status,
      status_novo: escolhido.statusNovo,
    });
  };

  const destino = tipoEscolhido && processoStatusLabel(tipoEscolhido.statusNovo);
  const dicaTipo = tipoEscolhido
    ? (tipoEscolhido.statusNovo === status ? `O processo continuará: ${destino}` : `O processo passará para: ${destino}`)
    : undefined;

  return (
    <Modal
      open
      onClose={onClose}
      closeDisabled={pending}
      title="Registrar movimento"
      footer={
        <>
          <Button type="button" variant="outline" disabled={pending} onClick={onClose}>Cancelar</Button>
          <Button type="submit" form={MOV_FORM_ID} variant="primary" disabled={pending || semOpcoes !== null} aria-busy={pending}>
            {pending ? 'Salvando…' : 'Salvar'}
          </Button>
        </>
      }
    >
      <FormProvider {...form}>
        <form id={MOV_FORM_ID} aria-label="Registrar movimento" noValidate onSubmit={form.handleSubmit(submit)}
              className="space-y-3">
          <div className="space-y-1">
            <label htmlFor="movimento-status-atual" className="block text-sm font-medium text-text">Status atual</label>
            <input id="movimento-status-atual" readOnly value={processoStatusLabel(status)}
                   className={`${controlClass} bg-surface`} />
          </div>
          <Field name="data_movimento" id="movimento-data" label="Data" type="date" required />
          {semOpcoes
            ? <p role="status" className="text-sm text-muted">{semOpcoes}</p>
            : <SelectField name="tipo" id="movimento-tipo" label="Tipo" required placeholder="Selecione o tipo"
                           options={opcoes.map((o) => ({ value: o.tipo, label: o.tipo }))} hint={dicaTipo} />}
          <TextareaField name="descricao" id="movimento-descricao" label="Descrição" rows={3}
                         maxLength={2000} rules={{ minLength: minLength('Descrição', 2) }} />
        </form>
      </FormProvider>
    </Modal>
  );
};
