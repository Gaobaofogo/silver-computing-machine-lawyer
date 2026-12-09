import React, { useEffect, useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { FormProvider, useForm } from 'react-hook-form';
import { useEntityList, type EntityListFilters } from '../../hooks/useEntityList';
import { apiErrorMessage, apiFetch } from '../../lib/api';
import { useUsers } from './useUsers';
import { controlClass, Field, SelectField } from '../../fields';
import { Button } from '../../ui/Button';
import { DataTable, type DataTableColumn } from '../../ui/DataTable';
import { EmptyState } from '../../ui/EmptyState';
import { useToast } from '../../ui/Toast';
import { useConfirm } from '../../ui/useConfirm';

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
  escritorio_id: string;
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

// A tabela lista /vinculos/me (os vínculos do próprio admin; ver ticket 04).
const ENDPOINT = '/vinculos/me';
const FILTERS = ['role', 'escritorio_id'] as const;
type Filtros = EntityListFilters<(typeof FILTERS)[number]>;

const selectVinculos = (body: VinculosEscritorioResponse) => body.vinculos;

const matchesVinculo = (v: VinculoRow, f: Filtros) =>
  (!f.role || v.role === f.role) && (!f.escritorio_id || v.escritorio_id === f.escritorio_id);

const formatData = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString('pt-BR') : '—');

export const AdminVinculos: React.FC = () => {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const [erro, setErro] = useState<string | null>(null);
  const toast = useToast();
  const [carregando, setCarregando] = useState(false);
  const form = useForm<VinculoForm>({ defaultValues: VAZIO });

  const list = useEntityList({
    endpoint: ENDPOINT,
    filters: FILTERS,
    selectRows: selectVinculos,
    mode: 'client',
    matches: matchesVinculo,
  });
  const [filtros, setFiltros] = useState<Filtros>(list.filters);
  useEffect(() => setFiltros(list.filters), [list.filters]);
  const refetchVinculos = () => {
    void qc.invalidateQueries({ queryKey: ['entity-list', ENDPOINT] });
    void qc.invalidateQueries({ queryKey: ['vinculos'] });
  };

  // Lista de escritórios disponíveis para seleção
  const { data: escritoriosData, isLoading: isLoadingEscritorios } = useQuery<EscritoriosResponse>({
    queryKey: ['escritorios'],
    queryFn: () => apiFetch<EscritoriosResponse>('/escritorios'),
    retry: false,
  });

  const escritorios = escritoriosData?.escritorios ?? [];
  const nomeEscritorio = useMemo(
    () => new Map(escritorios.map((e) => [e.escritorio_id, e.nome_fantasia])),
    [escritorios],
  );

  // Lista de usuários (para login → UUID)
  const { data: usersData, isLoading: isUsersLoading } = useUsers();
  const loginDe = useMemo(
    () => new Map((usersData?.users ?? []).map((u) => [u.user_id, u.login])),
    [usersData],
  );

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
      refetchVinculos();
    },
    onError: (e) => toast.error(apiErrorMessage(e, 'Erro na operação.')),
  });

  const remover = useMutation({
    mutationFn: (vinculoId: string) =>
      apiFetch(`/vinculos/${vinculoId}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Vínculo removido.');
      refetchVinculos();
    },
    onError: (e) => toast.error(apiErrorMessage(e, 'Erro na operação.')),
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

      const escritorio_id = formValues.escritorio_id || (escritorios.length > 0 ? escritorios[0].escritorio_id : '');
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

  const columns: DataTableColumn<VinculoRow>[] = [
    { header: 'Usuário', cell: (v) => loginDe.get(v.user_id) ?? v.user_id },
    { header: 'Papel', cell: (v) => v.role },
    { header: 'Escritório', cell: (v) => nomeEscritorio.get(v.escritorio_id) ?? v.escritorio_id },
    { header: 'Criado em', cell: (v) => formatData(v.created_at), className: 'whitespace-nowrap' },
    {
      header: 'Ações',
      cell: (v) => (
        <Button
          type="button"
          variant="ghost"
          className="text-error"
          disabled={remover.isPending}
          onClick={async () => {
            const ok = await confirm({ title: 'Remover este vínculo?', confirmLabel: 'Remover', destructive: true });
            if (ok) remover.mutate(v.vinculo_id);
          }}
        >
          Remover
        </Button>
      ),
    },
  ];

  if (isUsersLoading || isLoadingEscritorios) {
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
            options={escritorios.map((esc) => ({ value: esc.escritorio_id, label: esc.nome_fantasia }))}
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

      <form
        onSubmit={(e) => { e.preventDefault(); list.setFilters(filtros); }}
        className="flex flex-wrap items-end gap-4"
        aria-label="Filtros"
      >
        <label className="flex flex-col text-sm font-medium text-muted">Filtrar por papel
          <select className={controlClass} value={filtros.role} onChange={(e) => setFiltros({ ...filtros, role: e.target.value })}>
            <option value="">Todos</option>
            {ROLE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
        <label className="flex flex-col text-sm font-medium text-muted">Filtrar por escritório
          <select className={controlClass} value={filtros.escritorio_id} onChange={(e) => setFiltros({ ...filtros, escritorio_id: e.target.value })}>
            <option value="">Todos</option>
            {escritorios.map((esc) => <option key={esc.escritorio_id} value={esc.escritorio_id}>{esc.nome_fantasia}</option>)}
          </select>
        </label>
        <Button type="submit" variant="primary">Filtrar</Button>
      </form>

      <DataTable
        ariaLabel="Vínculos"
        columns={columns}
        rows={list.rows}
        rowKey={(v) => v.vinculo_id}
        isLoading={list.isLoading}
        error={list.error ? apiErrorMessage(list.error, 'Erro ao carregar vínculos.') : null}
        emptyState={<EmptyState title="Nenhum vínculo encontrado." />}
        pagination={{ page: list.page, pageCount: list.pageCount, total: list.total, onPageChange: list.setPage }}
      />
    </section>
  );
};

export default AdminVinculos;