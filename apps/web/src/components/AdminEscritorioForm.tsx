import React, { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm, Controller, FormProvider, HandleSubmit } from 'react-hook-form';
import { apiFetch, ApiError } from '../lib/api';
import type { Office } from '../contexts/OfficeContext';
import { CnpjField } from './CnpjField';
import { TelefoneField } from './TelefoneField';
import { EmailField } from './EmailField';
import { CepField } from './CepField';

interface FormData {
  razao_social: string;
  nome_fantasia: string;
  cnpj: string;
  endereco: string;
  telefone: string;
  email: string;
  responsavel_id: string;
}

export const AdminEscritorioForm: React.FC = () => {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const isEdit = !!id;

  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<FormData>({
    defaultValues: {
      razao_social: '',
      nome_fantasia: '',
      cnpj: '',
      endereco: '',
      telefone: '',
      email: '',
      responsavel_id: '',
    },
  });

  const { data: existing, isLoading: loadingExisting } = useQuery<{
    status: string;
    escritorio: Office;
  }>({
    queryKey: ['escritorio', id],
    queryFn: () => apiFetch(`/escritorios/${encodeURIComponent(id!)}`),
    enabled: isEdit,
  });

  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);

  // Preencher form quando carregar para edição
  useEffect(() => {
    if (existing?.escritorio) {
      register('razao_social', { required: true });
      register('nome_fantasia', { required: true });
      register('cnpj', { required: true });
      register('endereco', { required: true });
      register('telefone', { required: true });
      register('email', { required: true });
      register('responsavel_id', { required: true });
    }
  }, [existing, register]);

  const onSubmit = async (data: FormData) => {
    setErro(null);
    setCarregando(true);
    try {
      const body = {
        razao_social: data.razao_social,
        nome_fantasia: data.nome_fantasia,
        cnpj: data.cnpj,
        endereco: data.endereco,
        telefone: data.telefone,
        email: data.email,
        responsavel_id: data.responsavel_id,
      };

      if (isEdit) {
        await apiFetch(`/escritorios/${id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
      } else {
        await apiFetch('/escritorios', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
      }
      navigate('/escritorios');
    } catch (e) {
      setErro(e instanceof ApiError ? `Erro na API (${e.status}).` : 'Erro ao salvar escritório.');
    } finally {
      setCarregando(false);
    }
  };

  return (
    <FormProvider {...{ control, handleSubmit: onSubmit }}>
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <label>Razão Social <span className="text-error ml-1">*</span></label>
        <Controller
          name="razao_social"
          control={control}
          render={({ field }) => (
            <input
              value={field.value}
              onChange={(e) => field.onChange(e.target.value)}
              className="w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary"
            />
          )}
        />
        {errors.razao_social && <p role="alert" className="text-error text-sm">Razão Social é obrigatória.</p>}

        <label>Nome Fantasia <span className="text-error ml-1">*</span></label>
        <Controller
          name="nome_fantasia"
          control={control}
          render={({ field }) => (
            <input
              value={field.value}
              onChange={(e) => field.onChange(e.target.value)}
              className="w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary"
            />
          )}
        />
        {errors.nome_fantasia && <p role="alert" className="text-error text-sm">Nome Fantasia é obrigatório.</p>}

        <CnpjField
          name="cnpj"
          control={control}
          label="CNPJ"
          required={true}
          error={errors.cnpj?.message ?? undefined}
        />

        <label>Endereço <span className="text-error ml-1">*</span></label>
        <Controller
          name="endereco"
          control={control}
          render={({ field }) => (
            <input
              value={field.value}
              onChange={(e) => field.onChange(e.target.value)}
              className="w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary"
            />
          )}
        />
        {errors.endereco && <p role="alert" className="text-error text-sm">Endereço é obrigatório.</p>}

        <TelefoneField
          name="telefone"
          control={control}
          label="Telefone"
          required={true}
          error={errors.telefone?.message ?? undefined}
        />

        <EmailField
          name="email"
          control={control}
          label="E-mail"
          error={errors.email?.message ?? undefined}
        />

        <CepField
          name="cep"
          control={control}
          label="CEP"
          error={errors.cep?.message ?? undefined}
        />

        {erro && <p role="alert" className="text-error text-sm">{erro}</p>}

        <button type="submit" disabled={carregando} className="bg-primary text-white px-4 py-2 rounded">
          {carregando ? 'Salvando...' : 'Salvar'}
        </button>
      </form>
    </FormProvider>
  );
};