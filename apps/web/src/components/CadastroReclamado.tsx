import React, { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { apiFetch, ApiError } from '../lib/api';
import type { Reclamado } from '../types/api';
import { CpfField } from './CpfField';
import { CnpjField } from './CnpjField';
import { TelefoneField } from './TelefoneField';
import { EmailField } from './EmailField';
import { CepField } from './CepField';

const ESTADO_CIVIS = ['Solteiro', 'Casado', 'Divorciado', 'Viúvo', 'Separado Judicialmente'];

const UF_VALIDAS = [
  'AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG',
  'PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO',
];

interface CadastroReclamadoForm {
  tipo: '' | 'pf' | 'pj';
  cpf?: string;
  estado_civil?: string;
  cnpj?: string;
  razao?: string;
  nome?: string;
  observacao?: string;
  telefone?: string;
  email?: string;
  logradouro: string;
  numero: string;
  bairro: string;
  cidade: string;
  uf: string;
  cep: string;
}

export const CadastroReclamado: React.FC<{ onCreated?: (reclamado: Reclamado) => void }> = ({ onCreated }) => {
  const { register, handleSubmit, control, formState: { errors, isSubmitting } } = useForm<CadastroReclamadoForm>({
    defaultValues: { tipo: '', cpf: '', estado_civil: '', cnpj: '', razao: '', nome: '', observacao: '', telefone: '', email: '', logradouro: '', numero: '', bairro: '', cidade: '', uf: '', cep: '' },
  });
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
    if (values.cpf) body.cpf = values.cpf;
    if (values.cnpj) body.cnpj = values.cnpj;
    if (values.razao) body.razao = values.razao;
    if (values.nome) body.nome = values.nome;
    if (values.observacao) body.observacao = values.observacao;
    if (values.telefone) body.telefone = values.telefone;
    if (values.email) body.email = values.email;
    if (values.estado_civil) body.estado_civil = values.estado_civil;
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
    <form aria-label="Cadastro de Reclamado" onSubmit={handleSubmit(onSubmit)}>
      <div className="space-y-4">
        <label htmlFor="tipo">
          Tipo <span className="text-error ml-1">*</span>
        </label>
        <select id="tipo" required aria-label="Tipo de Reclamado" className="w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary"
                {...register('tipo', { required: true })}>
          <option value="">Selecione</option>
          <option value="pf">PF</option>
          <option value="pj">PJ</option>
        </select>

        {tipo === 'pf' && (
          <CpfField
            name="cpf"
            control={control}
            label="CPF"
            error={errors.cpf?.message ?? undefined}
            required
          />
        )}

        {tipo === 'pj' && (
          <CnpjField
            name="cnpj"
            control={control}
            label="CNPJ"
            error={errors.cnpj?.message ?? undefined}
            required
          />
        )}

        {tipo === 'pj' && (
          <>
            <label htmlFor="razao">Razão Social <span className="text-error ml-1">*</span></label>
            <input id="razao" maxLength={100} aria-label="Razão social do Reclamado" className="w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary"
                   {...register('razao', { required: true })} />
            {errors.razao && <p role="alert">Razão Social é obrigatória.</p>}
          </>
        )}

        <label htmlFor="nome" className="block">Nome</label>
        <input id="nome" type="text" maxLength={200} aria-label="Nome do Reclamado" className="w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary" {...register('nome')} />

        <label htmlFor="observacao" className="block">Observações</label>
        <textarea id="observacao" maxLength={2000} aria-label="Observações do Reclamado" className="w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary" {...register('observacao')} />

        <TelefoneField
          name="telefone"
          control={control}
          label="Telefone"
          error={errors.telefone?.message ?? undefined}
        />

        <EmailField
          name="email"
          control={control}
          label="Email"
          error={errors.email?.message ?? undefined}
        />

        <fieldset>
          <legend>Endereço</legend>
          <label htmlFor="logradouro">Logradouro</label>
          <input id="logradouro" minLength={3} maxLength={200} className="w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary"
                 {...register('logradouro', { required: true, minLength: 3 })} />

          <label htmlFor="numero">Número</label>
          <input id="numero" minLength={1} maxLength={10} className="w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary"
                 {...register('numero', { required: true })} />

          <label htmlFor="bairro">Bairro</label>
          <input id="bairro" minLength={2} maxLength={100} className="w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary"
                 {...register('bairro', { required: true, minLength: 2 })} />

          <label htmlFor="cidade">Cidade</label>
          <input id="cidade" minLength={2} maxLength={100} className="w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary"
                 {...register('cidade', { required: true, minLength: 2 })} />

          <label htmlFor="uf">UF <span className="text-error ml-1">*</span></label>
          <select id="uf" className="w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary" {...register('uf', { required: true })}>
            <option value="">Selecione</option>
            {UF_VALIDAS.map((u) => (
              <option key={u} value={u}>{u}</option>
            ))}
          </select>

          <CepField
            name="cep"
            control={control}
            label="CEP"
            error={errors.cep?.message ?? undefined}
          />
        </fieldset>

        {erro && <p role="alert" className="text-error text-sm">{erro}</p>}

        <button type="submit" disabled={isSubmitting} className="bg-primary text-on-primary px-4 py-2 rounded">Cadastrar Reclamado</button>

        <p className="text-xs text-muted mt-2">* Campos obrigatórios <span className="underline">azul</span>; PF exige CPF, PJ exige CNPJ e Razão Social. CPF/CNPJ registrados sob LGPD. CPF e CNPJ podem coexistir (issue 08/09).</p>
      </div>
    </form>
  );
};