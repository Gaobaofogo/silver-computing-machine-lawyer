import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { FormProvider, useForm } from 'react-hook-form';
import { apiFetch, ApiError } from '../lib/api';
import { useUsers, type UserOut } from '../hooks/useUsers';
import { Field, SelectField } from '../fields';
import { useToast } from './ui/Toast';
import { useConfirm } from './ui/useConfirm';

interface VinculoRow {
  vinculo_id: string;
  user_id: string;
  escritorio_id: string;
  role: 'advogado' | 'assistente';
  created_at?: string | null;
}

interface VinculosEscritorioResponse {
  status: string;
  vinculos: VinculoRow[];
}

interface Escritorio {
  id: string;
  razao_social: string;
  nome_fantasia: string;
  cnpj: string;
  endereco?: string;
  telefone?: string | null;
  email?: string | null;
  responsavel_id?: string;
  created_at?: string | null;
  updated_at?: string | null;
}

interface EscritoriosResponse {
  status: string;
  escritorios: Escritorio[];
}

type RoleOption = 'advogado' | 'assistente';

interface VinculoForm {
  login: string;
  role: RoleOption;
  escritorio_id: string;
}

const VAZIO: VinculoForm = { login: '', role: 'advogado', escritorio_id: '' };
const ROLE_OPTIONS = [
  { value: 'advogado', label: 'advogado' },
  { value: 'assistente', label: 'assistente' },
];

const errMsg = (e: unknown) => {
  if (e instanceof ApiError) {
    const d = (e.body as any)?.detail;
    return `${e.status}: ${typeof d === 'string' ? d : JSON.stringify(d ?? e.message)}`;
  }
  return 'Erro na operação.';
};

export const AdminVinculos: React.FC = () => {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const [erro, setErro] = useState<string | null>(null);
  const toast = useToast();
  const [carregando, setCarregando] = useState(false);
  const form = useForm<VinculoForm>({ defaultValues: VAZIO });

  // O usuário do escritório atual vem da query de /vinculos/me
  const { data: vinculoData, isLoading: isVinculoLoading } = useQuery<VinculosEscritorioResponse>({
    queryKey: ['vinculos'],
    queryFn: () => apiFetch<VinculosEscritorioResponse>('/vinculos/me'),
    retry: false,
  });

  const vinculos = vinculoData?.vinculos ?? [];

  // Lista de escritórios disponíveis para seleção
  const { data: escritoriosData, isLoading: isLoadingEscritorios } = useQuery<EscritoriosResponse>({
    queryKey: ['escritorios'],
    queryFn: () => apiFetch<EscritoriosResponse>('/escritorios'),
    retry: false,
  });

  const escritorios = escritoriosData?.escritorios ?? [];

  // Lista de usuários (para login → UUID)
  const { data: usersData, isLoading: isUsersLoading } = useUsers();

  const userIdFromLogin = (login: string) => {
    if (isUsersLoading) return null;
    const user = usersData?.users.find(u => u.login === login);
    return user?.user_id ?? null;
  };

  const criar = useMutation({
    mutationFn: (v: { user_id: string; escritorio_id: string; role: string }) =>
      apiFetch('/vinculos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(v),
      }),
    onSuccess: () => {
      toast.success('Vínculo criado.');
      setErro(null);
      form.reset(VAZIO);
      void qc.invalidateQueries({ queryKey: ['vinculos'] });
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  const remover = useMutation({
    mutationFn: (vinculoId: string) =>
      apiFetch(`/vinculos/${vinculoId}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Vínculo removido.');
      void qc.invalidateQueries({ queryKey: ['vinculos'] });
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  const submit = async (formValues: VinculoForm) => {
    setErro(null);
    setCarregando(true);
    try {
      const login = formValues.login;
      const user_id = userIdFromLogin(login);
      
      if (!user_id) {
        setErro('Usuário não encontrado');
        setCarregando(false);
        return;
      }

      const escritorio_id = formValues.escritorio_id || (escritorios.length > 0 ? escritorios[0].id : '');
      if (!escritorio_id) {
        setErro('Nenhum escritório disponível para seleção.');
        setCarregando(false);
        return;
      }

      // A OAB vive no cadastro do usuário (ADR-0008 §3): o backend recusa (422)
      // vínculo advogado de usuário sem OAB, e o erro aparece como aviso (useToast).
      await criar.mutateAsync({ user_id, escritorio_id, role: formValues.role });
    } catch {
      // erro tratado pelo onError da mutation
    } finally {
      setCarregando(false);
    }
  };

  if (isVinculoLoading || isUsersLoading || isLoadingEscritorios) {
    return <p className="p-6">Carregando vínculos…</p>;
  }

  return (
    <section className="p-6 space-y-6">
      <h1 className="text-2xl font-bold text-primary">Gestão de Vínculos</h1>
      <p className="text-muted text-sm">
        Vincule usuários ao escritório atual. O papel determina as permissões dentro deste escritório.
      </p>

      {erro && (
        <div role="alert" className="text-error text-sm p-2 bg-error/10 border border-error/30 rounded mb-4">
          {erro}
        </div>
      )}

      <FormProvider {...form}>
        <form noValidate onSubmit={form.handleSubmit(submit)} className="flex flex-wrap gap-4 items-end max-w-lg">
          <Field name="login" label="Login do usuário" required autoComplete="off" />
          <SelectField name="role" label="Papel" options={ROLE_OPTIONS} />
          <SelectField
            name="escritorio_id"
            label="Escritório"
            placeholder="Selecione um escritório"
            options={escritorios.map((esc) => ({ value: esc.id, label: `${esc.nome_fantasia} (${esc.id})` }))}
            disabled={escritorios.length === 0}
          />
          <button
            type="submit"
            disabled={carregando}
            className="rounded bg-primary text-on-primary py-2 px-4 disabled:opacity-60"
          >
            {carregando ? 'Vinculando…' : 'Vincular'}
          </button>
        </form>
      </FormProvider>

      <table className="min-w-full text-sm border">
        <thead>
          <tr>
            <th className="border px-2 py-1">Usuário</th>
            <th className="border px-2 py-1">Papel</th>
            <th className="border px-2 py-1">Escritório</th>
            <th className="border px-2 py-1">Criado</th>
            <th className="border px-2 py-1">Ações</th>
          </tr>
        </thead>
        <tbody>
          {vinculos.map((v) => (
            <tr key={v.vinculo_id}>
              <td className="border px-2 py-1">{v.user_id}</td>
              <td className="border px-2 py-1">{v.role}</td>
              <td className="border px-2 py-1">{v.escritorio_id}</td>
              <td className="border px-2 py-1 text-xs">
                {v.created_at ?? '—'}
              </td>
              <td className="border px-2 py-1">
                <button
                  type="button"
                  disabled={remover.isPending}
                  onClick={async () => {
                    const ok = await confirm({
                      title: 'Remover este vínculo?',
                      confirmLabel: 'Remover',
                      destructive: true,
                    });
                    if (ok) remover.mutate(v.vinculo_id);
                  }}
                  className="underline text-error text-xs"
                >
                  Remover
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
};

export default AdminVinculos;