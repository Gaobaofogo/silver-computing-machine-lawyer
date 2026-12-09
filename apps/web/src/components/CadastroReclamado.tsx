import React, { useState } from 'react';
import { FormProvider, useForm, useWatch } from 'react-hook-form';
import { apiFetch, ApiError } from '../lib/api';
import type { Reclamado } from '../types/api';
import { Field, SelectField, TextareaField, masks } from '../fields';

const TIPOS = [
  { value: 'pf', label: 'PF' },
  { value: 'pj', label: 'PJ' },
] as const;

const UFS = [
  'AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG',
  'PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO',
].map((uf) => ({ value: uf, label: uf }));

const minLength = (label: string, value: number) => ({
  value,
  message: `${label} deve ter ao menos ${value} caracteres.`,
});

interface CadastroReclamadoForm {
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

const EMPTY_FORM: CadastroReclamadoForm = {
  tipo: '', cpf: '', cnpj: '', razao: '', nome: '', observacao: '', telefone: '', email: '',
  logradouro: '', numero: '', bairro: '', cidade: '', uf: '', cep: '',
};

export const CadastroReclamado: React.FC<{ onCreated?: (reclamado: Reclamado) => void }> = ({ onCreated }) => {
  const form = useForm<CadastroReclamadoForm>({ defaultValues: EMPTY_FORM, shouldUnregister: true });
  const { handleSubmit, control, formState: { isSubmitting } } = form;
  const tipo = useWatch({ control, name: 'tipo' });
  const [erro, setErro] = useState<string | null>(null);

  const onSubmit = async (values: CadastroReclamadoForm) => {
    setErro(null);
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
    try {
      const resp = await apiFetch<{ status: string; reclamado: Reclamado }>('/reclamados', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      onCreated?.(resp.reclamado);
    } catch (e) {
      setErro(e instanceof ApiError ? `Erro na API (${e.status}).` : 'Erro ao cadastrar reclamado.');
    }
  };

  return (
    <FormProvider {...form}>
      <form aria-label="Cadastro de Reclamado" noValidate onSubmit={handleSubmit(onSubmit)}>
        <div className="space-y-4">
          <SelectField name="tipo" label="Tipo" required options={TIPOS} placeholder="Selecione" />

          {tipo === 'pf' && <Field name="cpf" label="CPF" mask={masks.cpf} required />}

          {tipo === 'pj' && (
            <>
              <Field name="cnpj" label="CNPJ" mask={masks.cnpj} required />
              <Field
                name="razao"
                label="Razão Social"
                required
                maxLength={100}
                rules={{ minLength: minLength('Razão Social', 2) }}
              />
            </>
          )}

          <Field name="nome" label="Nome" maxLength={200} />
          <TextareaField
            name="observacao"
            label="Observações"
            maxLength={2000}
            rules={{ minLength: minLength('Observações', 2) }}
          />
          <Field name="telefone" label="Telefone" mask={masks.telefone} />
          <Field name="email" label="E-mail" mask={masks.email} />

          <fieldset className="space-y-4">
            <legend className="text-sm font-semibold text-text">Endereço</legend>
            <Field
              name="logradouro"
              label="Logradouro"
              required
              maxLength={200}
              rules={{ minLength: minLength('Logradouro', 3) }}
            />
            <Field name="numero" label="Número" required maxLength={10} />
            <Field
              name="bairro"
              label="Bairro"
              required
              maxLength={100}
              rules={{ minLength: minLength('Bairro', 2) }}
            />
            <Field
              name="cidade"
              label="Cidade"
              required
              maxLength={100}
              rules={{ minLength: minLength('Cidade', 2) }}
            />
            <SelectField name="uf" label="UF" required options={UFS} placeholder="Selecione" />
            <Field name="cep" label="CEP" mask={masks.cep} required />
          </fieldset>

          {erro && <p role="alert" className="text-error text-sm">{erro}</p>}

          <button type="submit" disabled={isSubmitting} className="bg-primary text-on-primary px-4 py-2 rounded">
            Cadastrar Reclamado
          </button>

          <p className="text-xs text-muted mt-2">
            * Campos obrigatórios. PF exige CPF; PJ exige CNPJ e Razão Social. CPF/CNPJ registrados sob LGPD.
          </p>
        </div>
      </form>
    </FormProvider>
  );
};
