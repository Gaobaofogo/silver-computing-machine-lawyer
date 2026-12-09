import React, { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { apiFetch, ApiError } from '../lib/api';
import { CnpjField } from './CnpjField';
import { TelefoneField } from './TelefoneField';
import { EmailField } from './EmailField';
import { useToast } from './ui/Toast';

interface FormData {
  razao_social: string;
  nome_fantasia: string;
  cnpj: string;
  endereco: string;
  telefone: string;
  email: string;
  responsavel_id: string;
}

/** Shape returned by GET /escritorios/{id} (escritorio_to_dict). */
interface EscritorioResponse {
  status: string;
  escritorio: {
    escritorio_id: string;
    razao_social: string;
    nome_fantasia: string;
    cnpj: string;
    endereco: string;
    telefone: string | null;
    email: string | null;
    responsavel_id: string;
  };
}

const EMPTY_FORM: FormData = {
  razao_social: '',
  nome_fantasia: '',
  cnpj: '',
  endereco: '',
  telefone: '',
  email: '',
  responsavel_id: '',
};

const INPUT_CLASS =
  'w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary';

export const AdminEscritorioForm: React.FC = () => {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const isEdit = !!id;

  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<FormData>({ defaultValues: EMPTY_FORM });

  const { data: existing } = useQuery<EscritorioResponse>({
    queryKey: ['escritorio', id],
    queryFn: () => apiFetch(`/escritorios/${encodeURIComponent(id!)}`),
    enabled: isEdit,
  });

  const toast = useToast();
  const [carregando, setCarregando] = useState(false);

  useEffect(() => {
    const e = existing?.escritorio;
    if (!e) return;
    reset({
      razao_social: e.razao_social,
      nome_fantasia: e.nome_fantasia,
      cnpj: e.cnpj,
      endereco: e.endereco ?? '',
      telefone: e.telefone ?? '',
      email: e.email ?? '',
      responsavel_id: e.responsavel_id ?? '',
    });
  }, [existing, reset]);

  const onSubmit = async (data: FormData) => {
    setCarregando(true);
    try {
      const init = {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      };
      await apiFetch(isEdit ? `/escritorios/${encodeURIComponent(id!)}` : '/escritorios', init);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['escritorios'] }),
        qc.invalidateQueries({ queryKey: ['escritorio', id] }),
      ]);
      toast.success(isEdit ? 'Escritório atualizado.' : 'Escritório cadastrado.');
      navigate('/admin/escritorios');
    } catch (e) {
      toast.error(e instanceof ApiError ? `Erro na API (${e.status}).` : 'Erro ao salvar escritório.');
    } finally {
      setCarregando(false);
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
      <div className="space-y-2">
        <label htmlFor="razao_social">Razão Social <span className="text-error ml-1">*</span></label>
        <input id="razao_social" className={INPUT_CLASS} {...register('razao_social', { required: true })} />
        {errors.razao_social && <p role="alert" className="text-error text-sm">Razão Social é obrigatória.</p>}
      </div>

      <div className="space-y-2">
        <label htmlFor="nome_fantasia">Nome Fantasia <span className="text-error ml-1">*</span></label>
        <input id="nome_fantasia" className={INPUT_CLASS} {...register('nome_fantasia', { required: true })} />
        {errors.nome_fantasia && <p role="alert" className="text-error text-sm">Nome Fantasia é obrigatório.</p>}
      </div>

      <CnpjField
        name="cnpj"
        control={control}
        label="CNPJ"
        required={true}
        error={errors.cnpj?.message ?? undefined}
      />

      <div className="space-y-2">
        <label htmlFor="endereco">Endereço <span className="text-error ml-1">*</span></label>
        <input id="endereco" className={INPUT_CLASS} {...register('endereco', { required: true })} />
        {errors.endereco && <p role="alert" className="text-error text-sm">Endereço é obrigatório.</p>}
      </div>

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


      <button type="submit" disabled={carregando} className="bg-primary text-on-primary px-4 py-2 rounded">
        {carregando ? 'Salvando...' : 'Salvar'}
      </button>
    </form>
  );
};
