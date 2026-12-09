import React, { useState } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { apiFetch, ApiError } from '../lib/api';
import type { Cliente } from '../types/api';
import { CpfField } from './CpfField';
import { TelefoneField } from './TelefoneField';
import { EmailField } from './EmailField';
import { PisPasepField } from './PisPasepField';
import { RgField } from './RgField';
import { CepField } from './CepField';
import { CptField } from './CptField';
import { SerieField } from './SerieField';

const ESTADO_CIVIS = ['Solteiro', 'Casado', 'Divorciado', 'Viúvo', 'Separado Judicialmente'];

const UF_VALIDAS = [
  'AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG',
  'PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO',
];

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
  const { register, handleSubmit, control, formState: { errors, isSubmitting } } = useForm<CadastroClienteForm>({
    defaultValues: { nome_completo: '', cpf: '', telefone: '', email: '', logradouro: '', numero: '', bairro: '', cidade: '', uf: '', cep: '', estado_civil: '', profissao: '', ctps: '', serie: '', pis_pasep: '', rg: '', orgao: '', observacao: '' },
  });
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
    <form aria-label="Cadastro de Cliente" onSubmit={handleSubmit(onSubmit)}>
      <div className="space-y-4">
        <label htmlFor="nome_completo">
          Nome Completo <span className="text-error ml-1">*</span>
        </label>
        <input id="nome_completo" className="w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary"
               {...register('nome_completo', { required: true })} />
        {errors.nome_completo && <p role="alert">Nome Completo é obrigatório.</p>}

        <CpfField
          name="cpf"
          control={control}
          label="CPF"
          error={errors.cpf?.message ?? undefined}
          required
        />

        <TelefoneField
          name="telefone"
          control={control}
          label="Telefone"
          error={errors.telefone?.message ?? undefined}
          required={false}
        />

        <EmailField
          name="email"
          control={control}
          label="Email"
          error={errors.email?.message ?? undefined}
          required={false}
        />

        <label htmlFor="profissao">Profissão</label>
        <input id="profissao" className="w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary"
               {...register('profissao', { required: false })}/>
        {errors.profissao && <p role="alert">Profissão.</p>}

        <CptField
          name="ctps"
          control={control}
          label="CTPS"
          error={errors.ctps?.message ?? undefined}
          required={false}
        />

        <SerieField
          name="serie"
          control={control}
          label="Série"
          error={errors.serie?.message ?? undefined}
          required={false}
        />

        <PisPasepField
          name="pis_pasep"
          control={control}
          label="PIS/PASEP"
          error={errors.pis_pasep?.message ?? undefined}
          required={false}
        />

        <RgField
          name="rg"
          control={control}
          label="RG"
          error={errors.rg?.message ?? undefined}
          required={false}
        />

        <label htmlFor="orgao">Órgão</label>
        <input id="orgao" className="w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary"
               {...register('orgao', { required: false })}/>
        {errors.orgao && <p role="alert">Órgão.</p>}

        <fieldset>
          <legend>Endereço</legend>
          <label htmlFor="logradouro">Logradouro <span className="text-error ml-1">*</span></label>
          <input id="logradouro" className="w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary"
                 {...register('logradouro', { required: true })} />
          {errors.logradouro && <p role="alert">Logradouro é obrigatório.</p>}

          <label htmlFor="numero">Numero <span className="text-error ml-1">*</span></label>
          <input id="numero" className="w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary"
                 {...register('numero', { required: true })} />
          {errors.numero && <p role="alert">Número é obrigatório.</p>}

          <label htmlFor="bairro">Bairro <span className="text-error ml-1">*</span></label>
          <input id="bairro" className="w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary"
                 {...register('bairro', { required: true })} />
          {errors.bairro && <p role="alert">Bairro é obrigatório.</p>}

          <label htmlFor="cidade">Cidade <span className="text-error ml-1">*</span></label>
          <input id="cidade" className="w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary"
                 {...register('cidade', { required: true })} />
          {errors.cidade && <p role="alert">Cidade é obrigatório.</p>}

          <label htmlFor="uf">UF <span className="text-error ml-1">*</span></label>
          <select id="uf" className="w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary" {...register('uf', { required: true })}>
            <option value="">Selecione</option>
            {UF_VALIDAS.map((v) => (
              <option key={v} value={v}>{v}</option>
            ))}
          </select>
          {errors.uf && <p role="alert">UF é obrigatório.</p>}

          <CepField
            name="cep"
            control={control}
            label="CEP"
            error={errors.cep?.message ?? undefined}
            required={true}
          />
        </fieldset>

        <label htmlFor="estado_civil">Estado Civil <span className="text-error ml-1">*</span></label>
        <select id="estado_civil" className="w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary" {...register('estado_civil', { required: true })}>
          <option value="">Selecione</option>
          {ESTADO_CIVIS.map((v) => (
            <option key={v} value={v}>{v}</option>
          ))}
        </select>
        {errors.estado_civil && <p role="alert">Estado Civil é obrigatório.</p>}

        <label htmlFor="observacao">Observações</label>
        <textarea id="observacao" maxLength={2000} aria-label="Observações do Cliente" className="w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary"
                  {...register('observacao')} />

        {erro && <p role="alert" className="text-error text-sm">{erro}</p>}
        <button type="submit" disabled={isSubmitting} className="bg-primary text-on-primary px-4 py-2 rounded">Cadastrar Cliente</button>
        <p className="text-xs text-muted mt-2">* Campos obrigatórios <span className="underline">azul</span>; CPF registrado sob LGPD. Email/Telefone opcionais. Profissão, CTPS, Série, PIS/PASEP, RG e Órgão são opcionais.</p>
      </div>
    </form>
  );
};