import React, { useState } from 'react';
import { useForm, FormProvider } from 'react-hook-form';
import { apiFetch, ApiError } from '../lib/api';
import type { Cliente } from '../types/api';
import { Field, SelectField, TextareaField, masks } from '../fields';

const ESTADO_CIVIS = ['Solteiro', 'Casado', 'Divorciado', 'Viúvo', 'Separado Judicialmente'].map((v) => ({ value: v, label: v }));

const UF_VALIDAS = [
  'AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG',
  'PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO',
].map((v) => ({ value: v, label: v }));

interface CadastroClienteForm {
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

export const CadastroCliente: React.FC<{ onCreated?: (cliente: Cliente) => void }> = ({ onCreated }) => {
  const form = useForm<CadastroClienteForm>({
    defaultValues: { nome_completo: '', cpf: '', telefone: '', email: '', logradouro: '', numero: '', bairro: '', cidade: '', uf: '', cep: '', estado_civil: '', profissao: '', ctps: '', serie: '', pis_pasep: '', rg: '', orgao: '', observacao: '' },
  });
  const { handleSubmit, formState: { isSubmitting } } = form;
  const [erro, setErro] = useState<string | null>(null);

  const onSubmit = async (values: CadastroClienteForm) => {
    setErro(null);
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
    try {
      const resp = await apiFetch<{ status: string; cliente: Cliente }>('/clientes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      onCreated?.(resp.cliente);
    } catch (e) {
      setErro(e instanceof ApiError ? `Erro na API (${e.status}).` : 'Erro ao cadastrar cliente.');
    }
  };

  return (
    <FormProvider {...form}>
      <form aria-label="Cadastro de Cliente" noValidate onSubmit={handleSubmit(onSubmit)}>
        <div className="space-y-4">
          <Field name="nome_completo" label="Nome Completo" required />
          <Field name="cpf" label="CPF" mask={masks.cpf} required />
          <Field name="telefone" label="Telefone" mask={masks.telefone} />
          <Field name="email" label="Email" mask={masks.email} type="email" />
          <Field name="profissao" label="Profissão" />
          <Field name="ctps" label="CTPS" mask={masks.ctps} />
          <Field name="serie" label="Série" mask={masks.serie} />
          <Field name="pis_pasep" label="PIS/PASEP" mask={masks.pisPasep} />
          <Field name="rg" label="RG" mask={masks.rg} />
          <Field name="orgao" label="Órgão" />

          <fieldset className="space-y-4">
            <legend className="text-sm font-semibold text-text">Endereço</legend>
            <Field name="logradouro" label="Logradouro" required />
            <Field name="numero" label="Número" required />
            <Field name="bairro" label="Bairro" required />
            <Field name="cidade" label="Cidade" required />
            <SelectField name="uf" label="UF" options={UF_VALIDAS} placeholder="Selecione" required />
            <Field name="cep" label="CEP" mask={masks.cep} required />
          </fieldset>

          <SelectField name="estado_civil" label="Estado Civil" options={ESTADO_CIVIS} placeholder="Selecione" required />
          <TextareaField name="observacao" label="Observações" maxLength={2000} />

          {erro && <p role="alert" className="text-error text-sm">{erro}</p>}
          <button type="submit" disabled={isSubmitting} className="bg-primary text-on-primary px-4 py-2 rounded">Cadastrar Cliente</button>
          <p className="text-xs text-muted mt-2">* Campos obrigatórios; CPF registrado sob LGPD. Email/Telefone opcionais. Profissão, CTPS, Série, PIS/PASEP, RG e Órgão são opcionais.</p>
        </div>
      </form>
    </FormProvider>
  );
};
