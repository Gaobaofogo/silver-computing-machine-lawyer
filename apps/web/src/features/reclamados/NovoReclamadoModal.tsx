/**
 * NovoReclamadoModal — cadastro de Reclamado em modal sobre /reclamados
 * (spec docs/specs/unificar-paginas.md).
 */
import React, { useState } from 'react';
import { FormProvider, useForm, useWatch } from 'react-hook-form';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiErrorMessage, apiFetch } from '../../lib/api';
import { Field, SelectField, TextareaField, masks, minLength } from '../../fields';
import { Button } from '../../ui/Button';
import { Modal } from '../../ui/Modal';
import { useToast } from '../../ui/Toast';

const TIPOS = [
  { value: 'pf', label: 'PF' },
  { value: 'pj', label: 'PJ' },
] as const;

const UFS = [
  'AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG',
  'PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO',
].map((uf) => ({ value: uf, label: uf }));

interface NovoReclamadoForm {
  tipo: '' | 'pf' | 'pj';
  cpf: string;
  cnpj: string;
  razao: string;
  nome: string;
  observacao: string;
  telefone: string;
  email: string;
  logradouro: string;
  numero: string;
  bairro: string;
  cidade: string;
  uf: string;
  cep: string;
}

const EMPTY_FORM: NovoReclamadoForm = {
  tipo: '', cpf: '', cnpj: '', razao: '', nome: '', observacao: '', telefone: '', email: '',
  logradouro: '', numero: '', bairro: '', cidade: '', uf: '', cep: '',
};

const FORM_ID = 'novo-reclamado-form';

export interface NovoReclamadoModalProps {
  /** Chamado depois que o Reclamado foi salvo, com a lista já invalidada. */
  onSuccess: () => void;
  /** Chamado quando o usuário fecha o modal sem salvar. */
  onCancel: () => void;
}

export const NovoReclamadoModal: React.FC<NovoReclamadoModalProps> = ({ onSuccess, onCancel }) => {
  const form = useForm<NovoReclamadoForm>({ defaultValues: EMPTY_FORM, shouldUnregister: true });
  const { handleSubmit, control } = form;
  const tipo = useWatch({ control, name: 'tipo' });
  const toast = useToast();
  const queryClient = useQueryClient();
  const [apiError, setApiError] = useState<string | null>(null);

  const cadastrar = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      apiFetch('/reclamados', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      // A lista (useEntityList) e as opções do "Novo Processo".
      void queryClient.invalidateQueries({ queryKey: ['entity-list', '/reclamados'] });
      void queryClient.invalidateQueries({ queryKey: ['reclamados'] });
      toast.success('Reclamado cadastrado.');
    },
    onError: (e) => setApiError(apiErrorMessage(e, 'Erro ao cadastrar reclamado.')),
  });
  const busy = cadastrar.isPending;

  // Toda tentativa apaga o erro anterior da API, mesmo quando a validação do formulário barra o envio.
  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    setApiError(null);
    return handleSubmit(onSubmit)(e);
  };

  const onSubmit = (values: NovoReclamadoForm) => {
    if (busy) return;
    if (values.tipo !== 'pf' && values.tipo !== 'pj') return;
    const endereco = {
      logradouro: values.logradouro,
      numero: values.numero,
      bairro: values.bairro,
      cidade: values.cidade,
      uf: values.uf,
      cep: values.cep,
    };
    const body: Record<string, unknown> = { tipo: values.tipo, endereco };
    for (const key of ['cpf', 'cnpj', 'razao', 'nome', 'observacao', 'telefone', 'email'] as const) {
      if (values[key]) body[key] = values[key];
    }
    // Fechar fica aqui, e não na mutation: se o usuário saiu da lista, não é chamado e não o traz de volta.
    cadastrar.mutate(body, { onSuccess });
  };

  return (
    <Modal
      open
      onClose={onCancel}
      closeDisabled={busy}
      title="Novo Reclamado"
      footer={
        <>
          <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>Cancelar</Button>
          <Button type="submit" form={FORM_ID} variant="primary" disabled={busy} aria-busy={busy}>
            {busy ? 'Salvando…' : 'Cadastrar'}
          </Button>
        </>
      }
    >
      <FormProvider {...form}>
        <form id={FORM_ID} aria-label="Novo Reclamado" noValidate onSubmit={submit} className="space-y-3">
          {/* Os ids têm prefixo porque a lista atrás do diálogo já usa `cpf`, `nome` e outros nos filtros. */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <SelectField name="tipo" id="novo-reclamado-tipo" label="Tipo" required options={TIPOS} placeholder="Selecione" />
            {tipo === 'pf' && <Field name="cpf" id="novo-reclamado-cpf" label="CPF" mask={masks.cpf} required />}
            {tipo === 'pj' && <Field name="cnpj" id="novo-reclamado-cnpj" label="CNPJ" mask={masks.cnpj} required />}
          </div>
          {tipo === 'pj' && (
            <Field
              name="razao"
              id="novo-reclamado-razao"
              label="Razão Social"
              required
              maxLength={100}
              rules={{ minLength: minLength('Razão Social', 2) }}
            />
          )}
          <Field name="nome" id="novo-reclamado-nome" label="Nome" maxLength={200} />
          <TextareaField
            name="observacao"
            id="novo-reclamado-observacao"
            label="Observações"
            maxLength={2000}
            rules={{ minLength: minLength('Observações', 2) }}
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field name="telefone" id="novo-reclamado-telefone" label="Telefone" mask={masks.telefone} />
            <Field name="email" id="novo-reclamado-email" label="E-mail" mask={masks.email} />
          </div>

          <fieldset className="space-y-3">
            <legend className="text-sm font-semibold text-text">Endereço</legend>
            <Field
              name="logradouro"
              id="novo-reclamado-logradouro"
              label="Logradouro"
              required
              maxLength={200}
              rules={{ minLength: minLength('Logradouro', 3) }}
            />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field name="numero" id="novo-reclamado-numero" label="Número" required maxLength={10} />
              <Field
                name="bairro"
                id="novo-reclamado-bairro"
                label="Bairro"
                required
                maxLength={100}
                rules={{ minLength: minLength('Bairro', 2) }}
              />
              <Field
                name="cidade"
                id="novo-reclamado-cidade"
                label="Cidade"
                required
                maxLength={100}
                rules={{ minLength: minLength('Cidade', 2) }}
              />
              <SelectField name="uf" id="novo-reclamado-uf" label="UF" required options={UFS} placeholder="Selecione" />
              <Field name="cep" id="novo-reclamado-cep" label="CEP" mask={masks.cep} required />
            </div>
          </fieldset>

          <p className="text-xs text-muted">
            * Campos obrigatórios. PF exige CPF; PJ exige CNPJ e Razão Social. CPF/CNPJ registrados sob LGPD.
          </p>

          {apiError && <p role="alert" className="text-error text-sm">{apiError}</p>}
        </form>
      </FormProvider>
    </Modal>
  );
};
