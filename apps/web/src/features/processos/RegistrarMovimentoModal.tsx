/**
 * RegistrarMovimentoModal — registra um Movimento no Processo aberto.
 * O Tipo é escolhido entre os permitidos pela máquina de estados a partir do
 * status atual, e o POST leva `status_anterior`/`status_novo` (GLOSSARY 6.2.2).
 * Ao salvar, invalida as consultas de `['movimentos']` (linha do tempo e lista)
 * e a do Processo aberto (badge de Status), além do painel do Dashboard
 * (Processos parados).
 */
import React from 'react';
import { FormProvider, useForm } from 'react-hook-form';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiErrorMessage, apiFetch } from '../../lib/api';
import { Field, SelectField, TextareaField, minLength } from '../../fields';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Modal } from '../../ui/Modal';
import { useToast } from '../../ui/Toast';
import { motivoSemTipo, processoStatusLabel, processoStatusTone, tiposMovimento } from './processoStatus';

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
}> = ({ processoId, status: statusInicial, podeArquivar, onClose }) => {
  // Congelado na abertura (spec US17): um refetch com outro status não some com o
  // Tipo escolhido; uma transição já obsoleta volta da API como 409.
  const [status] = React.useState(statusInicial);
  const toast = useToast();
  const qc = useQueryClient();
  const form = useForm<MovimentoForm>({ defaultValues: { data_movimento: hoje(), tipo: '', descricao: '' } });
  const opcoes = tiposMovimento(status, podeArquivar);
  const opcaoDe = (tipo: string) => opcoes.find((o) => o.tipo === tipo);
  const tipoEscolhido = opcaoDe(form.watch('tipo'));
  const avisoSemTipo = motivoSemTipo(status, podeArquivar);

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
        // Dashboard: o Processo deixa de estar parado.
        qc.invalidateQueries({ queryKey: ['painel'] }),
      ]);
      toast.success('Movimento registrado.');
      onClose();
    },
    onError: (err) => toast.error(apiErrorMessage(err, 'Erro ao registrar movimento.')),
  });
  const pending = registrar.isPending;

  const submit = (v: MovimentoForm) => {
    const escolhido = opcaoDe(v.tipo);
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
          <Button type="submit" form={MOV_FORM_ID} variant="primary" disabled={pending || avisoSemTipo !== null} aria-busy={pending}>
            {pending ? 'Salvando…' : 'Salvar'}
          </Button>
        </>
      }
    >
      <FormProvider {...form}>
        <form id={MOV_FORM_ID} aria-label="Registrar movimento" noValidate onSubmit={form.handleSubmit(submit)}
              className="space-y-3">
          <dl className="space-y-1">
            <dt id="movimento-status-atual" className="text-sm font-medium text-text">Status atual</dt>
            <dd aria-labelledby="movimento-status-atual">
              <Badge tone={processoStatusTone(status)}>{processoStatusLabel(status)}</Badge>
            </dd>
          </dl>
          <Field name="data_movimento" id="movimento-data" label="Data" type="date" required />
          {avisoSemTipo
            ? <p role="status" className="text-sm text-muted">{avisoSemTipo}</p>
            : <SelectField name="tipo" id="movimento-tipo" label="Tipo" required placeholder="Selecione o tipo"
                           options={opcoes.map((o) => ({ value: o.tipo, label: o.tipo }))} hint={dicaTipo} />}
          <TextareaField name="descricao" id="movimento-descricao" label="Descrição" rows={3}
                         maxLength={2000} rules={{ minLength: minLength('Descrição', 2) }} />
        </form>
      </FormProvider>
    </Modal>
  );
};
