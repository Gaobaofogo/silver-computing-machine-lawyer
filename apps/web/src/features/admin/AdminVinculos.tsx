import React, { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { FormProvider, useForm } from 'react-hook-form';
import { useEntityList, type EntityListFilters } from '../../hooks/useEntityList';
import { apiErrorMessage, apiFetch, listLoadError } from '../../lib/api';
import { formatDate } from '../../lib/format';
import { useUsers } from './useUsers';
import { useCurrentOffice } from '../../contexts/OfficeContext';
import { controlClass, Field, SelectField } from '../../fields';
import { Button } from '../../ui/Button';
import { ClearFiltersButton } from '../../ui/ClearFiltersButton';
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

type RoleOption = 'advogado' | 'assistente';

interface VinculoForm {
  login: string;
  role: RoleOption;
}

const VAZIO: VinculoForm = { login: '', role: 'advogado' };
const ROLE_OPTIONS = [
  { value: 'advogado', label: 'advogado' },
  { value: 'assistente', label: 'assistente' },
];

const FILTERS = ['role'] as const;
type Filtros = EntityListFilters<(typeof FILTERS)[number]>;

const SEM_ESCRITORIO = 'Sem escritório ativo: vincule-se a um escritório para gerenciar vínculos.';

const selectVinculos = (body: VinculosEscritorioResponse) => body.vinculos;

const matchesVinculo = (v: VinculoRow, f: Filtros) => !f.role || v.role === f.role;

export const AdminVinculos: React.FC = () => {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const [erro, setErro] = useState<string | null>(null);
  const toast = useToast();
  const [carregando, setCarregando] = useState(false);
  const form = useForm<VinculoForm>({ defaultValues: VAZIO });
  const { currentOffice } = useCurrentOffice();
  // A tabela lista os vínculos do escritório atual (de todos os usuários dele).
  const endpoint = `/vinculos/escritorio/${encodeURIComponent(currentOffice?.escritorio_id ?? '')}`;

  const list = useEntityList({
    endpoint,
    enabled: currentOffice !== null,
    filters: FILTERS,
    selectRows: selectVinculos,
    mode: 'client',
    matches: matchesVinculo,
  });
  const refetchVinculos = () => {
    void qc.invalidateQueries({ queryKey: ['entity-list', endpoint] });
    void qc.invalidateQueries({ queryKey: ['vinculos'] });
  };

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

      if (!currentOffice) return;

      // A OAB vive no cadastro do usuário (ADR-0008 §3): o backend recusa (422)
      // vínculo advogado de usuário sem OAB, e o erro aparece como aviso (useToast).
      await criar.mutateAsync({ user_id, escritorio_id: currentOffice.escritorio_id, role: formValues.role });
    } catch {
      // erro tratado pelo onError da mutation
    } finally {
      setCarregando(false);
    }
  };

  const columns: DataTableColumn<VinculoRow>[] = [
    { header: 'Usuário', cell: (v) => loginDe.get(v.user_id) ?? v.user_id },
    { header: 'Papel', cell: (v) => v.role },
    { header: 'Criado em', cell: (v) => formatDate(v.created_at), className: 'whitespace-nowrap' },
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

  if (isUsersLoading) {
    return <p className="p-6">Carregando vínculos…</p>;
  }

  return (
    <section className="p-6 space-y-6">
      <h1 className="text-2xl font-bold text-primary">Gestão de Vínculos</h1>
      <p className="text-muted text-sm">
        Vincule usuários ao escritório atual. O papel determina as permissões dentro deste escritório.
      </p>
      <p className="text-sm">
        {currentOffice
          ? <>Os vínculos são criados no escritório <strong>{currentOffice.nome_fantasia}</strong>.</>
          : SEM_ESCRITORIO}
      </p>

      {erro && (
        <div role="alert" className="text-error text-sm p-2 bg-error/10 border border-error/30 rounded mb-4">
          {erro}
        </div>
      )}

      <FormProvider {...form}>
        <form noValidate onSubmit={form.handleSubmit(submit)} className="max-w-lg">
          {/* Sem escritório atual não há onde vincular: o formulário inteiro fica desabilitado. */}
          <fieldset disabled={!currentOffice} className="flex flex-wrap gap-4 items-end">
            <Field name="login" label="Login do usuário" required autoComplete="off" />
            <SelectField name="role" label="Papel" options={ROLE_OPTIONS} />
            <Button type="submit" disabled={carregando}>
              {carregando ? 'Vinculando…' : 'Vincular'}
            </Button>
          </fieldset>
        </form>
      </FormProvider>

      {/* Fora do formulário "Vincular": limpar o filtro nunca envia nem apaga o que foi digitado ali. */}
      <div className="flex flex-wrap gap-4 items-end">
        <label className="flex flex-col text-sm font-medium text-muted max-w-xs">Filtrar por papel
          <select className={controlClass} value={list.filters.role}
                  onChange={(e) => list.setFilters({ role: e.target.value }, { replace: true })}>
            <option value="">Todos</option>
            {ROLE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
        <ClearFiltersButton onClick={() => list.clearFilters({ replace: true })} />
      </div>

      <DataTable
        ariaLabel="Vínculos"
        columns={columns}
        rows={list.rows}
        rowKey={(v) => v.vinculo_id}
        isLoading={list.isLoading}
        error={list.error ? listLoadError(list.error, 'vínculos') : null}
        emptyState={<EmptyState title={currentOffice ? 'Nenhum vínculo encontrado.' : SEM_ESCRITORIO} />}
        pagination={{ page: list.page, pageCount: list.pageCount, total: list.total, onPageChange: list.setPage }}
      />
    </section>
  );
};

export default AdminVinculos;