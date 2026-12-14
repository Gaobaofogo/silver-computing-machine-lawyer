import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FormProvider, useForm } from 'react-hook-form';
import { apiFetch, ApiError } from '../../lib/api';
import { useUsers } from './useUsers';
import { Field, SelectField, TextareaField, masks, minLength, type SelectOption } from '../../fields';
import { useToast } from '../../ui/Toast';
import { EscritorioLogo } from './EscritorioLogo';

/** Os nove textos do Escritório que os relatórios imprimem. */
const TEXTOS = [
  'declaracao_hipossuficiencia',
  'outorgado',
  'contratado',
  'atividade',
  'das_despesas',
  'atos_processuais',
  'honorarios',
  'duracao_e_rescisao',
  'foro',
] as const;
type Texto = (typeof TEXTOS)[number];

/** Grupos do formulário: documento → (campo, rótulo, seção onde imprime). */
const GRUPOS_DE_TEXTO: { documento: string; campos: { name: Texto; label: string; secao: string }[] }[] = [
  {
    documento: 'Declaração de Hipossuficiência',
    campos: [{ name: 'declaracao_hipossuficiencia', label: 'Declaração de Hipossuficiência', secao: 'o corpo da Declaração de Hipossuficiência' }],
  },
  {
    documento: 'Procuração',
    campos: [{ name: 'outorgado', label: 'Outorgado', secao: '"2 - OUTORGADO" da Procuração' }],
  },
  {
    documento: 'Contrato',
    campos: [
      { name: 'contratado', label: 'Contratado', secao: '"CONTRATADO" do Contrato' },
      { name: 'atividade', label: 'Atividade', secao: '"3 - ATIVIDADE" do Contrato' },
      { name: 'das_despesas', label: 'Das Despesas', secao: '"4 - DAS DESPESAS" do Contrato' },
      { name: 'atos_processuais', label: 'Atos Processuais', secao: '"5 - ATOS PROCESSUAIS" do Contrato' },
      { name: 'honorarios', label: 'Honorários', secao: '"6 - HONORÁRIOS" do Contrato' },
      { name: 'duracao_e_rescisao', label: 'Duração e Rescisão', secao: '"7 - DURAÇÃO E RESCISÃO" do Contrato' },
      { name: 'foro', label: 'Foro', secao: '"8 - FORO" do Contrato' },
    ],
  },
];

type Textos = Record<Texto, string>;

interface FormData extends Textos {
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
    /** Caminho da API para o logo (`/escritorios/{id}/logo`) ou null sem logo. */
    logo_url?: string | null;
    updated_at?: string | null;
  } & Record<Texto, string | null>;
}

const EMPTY_FORM: FormData = {
  razao_social: '',
  nome_fantasia: '',
  cnpj: '',
  endereco: '',
  telefone: '',
  email: '',
  responsavel_id: '',
  ...(Object.fromEntries(TEXTOS.map((t) => [t, ''])) as Textos),
};

/** Campos opcionais em branco vão como null: o backend rejeita '' (tamanho mínimo). */
const toPayload = (data: FormData) => ({
  ...data,
  telefone: data.telefone.trim() || null,
  email: data.email.trim() || null,
  // Textos vão como escritos; em branco (ou só espaços) vira null.
  ...Object.fromEntries(TEXTOS.map((t) => [t, data[t].trim() ? data[t] : null])),
});

export const AdminEscritorioForm: React.FC = () => {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const isEdit = !!id;

  const form = useForm<FormData>({ defaultValues: EMPTY_FORM });
  const { handleSubmit, reset } = form;

  const { data: existing } = useQuery<EscritorioResponse>({
    queryKey: ['escritorio', id],
    queryFn: () => apiFetch(`/escritorios/${encodeURIComponent(id!)}`),
    enabled: isEdit,
  });
  const { data: usersData, isLoading: usersLoading } = useUsers();

  const toast = useToast();
  const [carregando, setCarregando] = useState(false);

  const responsavelAtual = existing?.escritorio?.responsavel_id;
  const responsaveis = useMemo<SelectOption[]>(() => {
    const users = usersData?.users ?? [];
    const options = users
      // Responsável é sempre um admin ativo; na edição, o atual continua na lista.
      .filter((u) => (u.ativo && u.role === 'admin') || u.user_id === responsavelAtual)
      .map((u) => ({ value: u.user_id, label: `${u.nome} (${u.login})` }));
    if (responsavelAtual && !options.some((o) => o.value === responsavelAtual)) {
      options.push({ value: responsavelAtual, label: responsavelAtual });
    }
    return options;
  }, [usersData, responsavelAtual]);

  // Fills the form once per Escritório: a later refetch (e.g. after a logo upload/removal)
  // must not discard unsaved edits. Waits for the users list so the Responsável option exists.
  const preenchidoPara = useRef<string | null>(null);
  useEffect(() => {
    const e = existing?.escritorio;
    if (!e || usersLoading || preenchidoPara.current === id) return;
    preenchidoPara.current = id ?? null;
    reset({
      razao_social: e.razao_social,
      nome_fantasia: e.nome_fantasia,
      cnpj: masks.cnpj.format(e.cnpj ?? ''),
      endereco: e.endereco ?? '',
      telefone: masks.telefone.format(e.telefone ?? ''),
      email: e.email ?? '',
      responsavel_id: e.responsavel_id ?? '',
      ...(Object.fromEntries(TEXTOS.map((t) => [t, e[t] ?? ''])) as Textos),
    });
  }, [existing, usersLoading, reset, id]);

  const onSubmit = async (data: FormData) => {
    setCarregando(true);
    try {
      const init = {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(toPayload(data)),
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
    <FormProvider {...form}>
      <form noValidate onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <Field
          name="razao_social"
          label="Razão Social"
          required
          maxLength={100}
          rules={{ minLength: minLength('Razão Social', 2) }}
        />
        <Field
          name="nome_fantasia"
          label="Nome Fantasia"
          required
          maxLength={100}
          rules={{ minLength: minLength('Nome Fantasia', 2) }}
        />
        <Field name="cnpj" label="CNPJ" mask={masks.cnpj} required />
        <Field
          name="endereco"
          label="Endereço"
          required
          maxLength={200}
          rules={{ minLength: minLength('Endereço', 3) }}
        />
        <Field name="telefone" label="Telefone" mask={masks.telefone} />
        <Field name="email" label="E-mail" mask={masks.email} maxLength={120} />
        <SelectField
          name="responsavel_id"
          label="Responsável"
          required
          options={responsaveis}
          placeholder={usersLoading ? 'Carregando usuários...' : 'Selecione'}
        />

        <EscritorioLogo
          escritorioId={id}
          logoUrl={existing?.escritorio?.logo_url}
          updatedAt={existing?.escritorio?.updated_at}
        />

        {GRUPOS_DE_TEXTO.map(({ documento, campos }) => (
          <fieldset key={documento} className="space-y-4">
            <legend className="text-sm font-semibold text-text">{documento}</legend>
            {campos.map(({ name, label, secao }) => (
              <TextareaField
                key={name}
                name={name}
                label={label}
                rows={name === 'honorarios' ? 10 : 5}
                hint={`Imprime em ${secao}. Se ficar vazio, imprime a seção vazia.`}
              />
            ))}
          </fieldset>
        ))}

        <button type="submit" disabled={carregando} className="bg-primary text-on-primary px-4 py-2 rounded">
          {carregando ? 'Salvando...' : 'Salvar'}
        </button>
      </form>
    </FormProvider>
  );
};
