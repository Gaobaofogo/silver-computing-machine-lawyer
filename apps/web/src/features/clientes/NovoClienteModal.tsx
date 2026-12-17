/**
 * NovoClienteModal — cadastro de Cliente em modal sobre /clientes
 * (spec docs/specs/unificar-paginas.md).
 */
import React, { useState } from 'react';
import { useForm, FormProvider } from 'react-hook-form';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiErrorMessage, apiFetch } from '../../lib/api';
import { Field, SelectField, TextareaField, masks } from '../../fields';
import { Button } from '../../ui/Button';
import { Modal } from '../../ui/Modal';
import { useToast } from '../../ui/Toast';

const ESTADO_CIVIS = ['Solteiro', 'Casado', 'Divorciado', 'Viúvo', 'Separado Judicialmente'].map((v) => ({ value: v, label: v }));

const UF_VALIDAS = [
  'AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG',
  'PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO',
].map((v) => ({ value: v, label: v }));

interface NovoClienteForm {
  nome_completo: string;
  cpf: string;
  telefone?: string;
  email?: string;
  profissao?: string;
  ctps?: string;
  serie?: string;
  pis_pasep?: string;
  rg?: string;
  orgao?: string;
  observacao?: string;
  logradouro: string;
  numero: string;
  bairro: string;
  cidade: string;
  uf: string;
  cep: string;
  estado_civil: string;
}

const FORM_ID = 'novo-cliente-form';

export interface NovoClienteModalProps {
  /** Chamado depois que o Cliente foi salvo, com a lista já invalidada. */
  onSuccess: () => void;
  /** Chamado quando o usuário fecha o modal sem salvar. */
  onCancel: () => void;
}

export const NovoClienteModal: React.FC<NovoClienteModalProps> = ({ onSuccess, onCancel }) => {
  const form = useForm<NovoClienteForm>({
    defaultValues: { nome_completo: '', cpf: '', telefone: '', email: '', logradouro: '', numero: '', bairro: '', cidade: '', uf: '', cep: '', estado_civil: '', profissao: '', ctps: '', serie: '', pis_pasep: '', rg: '', orgao: '', observacao: '' },
  });
  const { handleSubmit } = form;
  const toast = useToast();
  const queryClient = useQueryClient();
  const [apiError, setApiError] = useState<string | null>(null);

  const cadastrar = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      apiFetch('/clientes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      // A lista (useEntityList) e as opções do "Novo Processo".
      void queryClient.invalidateQueries({ queryKey: ['entity-list', '/clientes'] });
      void queryClient.invalidateQueries({ queryKey: ['clientes'] });
      toast.success('Cliente cadastrado.');
    },
    onError: (e) => setApiError(apiErrorMessage(e, 'Erro ao cadastrar cliente.')),
  });
  const busy = cadastrar.isPending;

  // Toda tentativa apaga o erro anterior da API, mesmo quando a validação do formulário barra o envio.
  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    setApiError(null);
    return handleSubmit(onSubmit)(e);
  };

  const onSubmit = (values: NovoClienteForm) => {
    if (busy) return;
    const body: Record<string, unknown> = {
      nome_completo: values.nome_completo,
      cpf: values.cpf,
      endereco: {
        logradouro: values.logradouro,
        numero: values.numero,
        bairro: values.bairro,
        cidade: values.cidade,
        uf: values.uf,
        cep: values.cep,
      },
      estado_civil: values.estado_civil,
    };
    if (values.telefone) body.telefone = values.telefone;
    if (values.email) body.email = values.email;
    if (values.profissao) body.profissao = values.profissao;
    if (values.ctps) body.ctps = values.ctps;
    if (values.serie) body.serie = values.serie;
    if (values.pis_pasep) body.pis_pasep = values.pis_pasep;
    if (values.rg) body.rg = values.rg;
    if (values.orgao) body.orgao = values.orgao;
    if (values.observacao) body.observacao = values.observacao;
    // Fechar fica aqui, e não na mutation: se o usuário saiu da lista, não é chamado e não o traz de volta.
    cadastrar.mutate(body, { onSuccess });
  };

  return (
    <Modal
      open
      onClose={onCancel}
      closeDisabled={busy}
      title="Novo Cliente"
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
        <form id={FORM_ID} aria-label="Novo Cliente" noValidate onSubmit={submit} className="space-y-3">
          {/* Os ids têm prefixo porque a lista atrás do diálogo já usa `cpf` e outros nos filtros. */}
          <Field name="nome_completo" id="novo-cliente-nome" label="Nome Completo" required />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field name="cpf" id="novo-cliente-cpf" label="CPF" mask={masks.cpf} required />
            <Field name="telefone" id="novo-cliente-telefone" label="Telefone" mask={masks.telefone} />
            <Field name="email" id="novo-cliente-email" label="Email" mask={masks.email} type="email" />
            <Field name="profissao" id="novo-cliente-profissao" label="Profissão" />
            <Field name="ctps" id="novo-cliente-ctps" label="CTPS" mask={masks.ctps} />
            <Field name="serie" id="novo-cliente-serie" label="Série" mask={masks.serie} />
            <Field name="pis_pasep" id="novo-cliente-pis-pasep" label="PIS/PASEP" mask={masks.pisPasep} />
            <Field name="rg" id="novo-cliente-rg" label="RG" mask={masks.rg} />
            <Field name="orgao" id="novo-cliente-orgao" label="Órgão" />
          </div>

          <fieldset className="space-y-3">
            <legend className="text-sm font-semibold text-text">Endereço</legend>
            <Field name="logradouro" id="novo-cliente-logradouro" label="Logradouro" required />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field name="numero" id="novo-cliente-numero" label="Número" required />
              <Field name="bairro" id="novo-cliente-bairro" label="Bairro" required />
              <Field name="cidade" id="novo-cliente-cidade" label="Cidade" required />
              <SelectField name="uf" id="novo-cliente-uf" label="UF" options={UF_VALIDAS} placeholder="Selecione" required />
              <Field name="cep" id="novo-cliente-cep" label="CEP" mask={masks.cep} required />
            </div>
          </fieldset>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <SelectField name="estado_civil" id="novo-cliente-estado-civil" label="Estado Civil" options={ESTADO_CIVIS} placeholder="Selecione" required />
          </div>
          <TextareaField name="observacao" id="novo-cliente-observacao" label="Observações" maxLength={2000} />

          <p className="text-xs text-muted">* Campos obrigatórios; CPF registrado sob LGPD. Email/Telefone opcionais. Profissão, CTPS, Série, PIS/PASEP, RG e Órgão são opcionais.</p>

          {apiError && <p role="alert" className="text-error text-sm">{apiError}</p>}
        </form>
      </FormProvider>
    </Modal>
  );
};
