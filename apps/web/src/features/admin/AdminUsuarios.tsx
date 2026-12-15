import React, { useEffect, useState } from 'react';
import { FormProvider, useForm, useWatch } from 'react-hook-form';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEntityList, type EntityListFilters } from '../../hooks/useEntityList';
import type { UserOut } from './useUsers';
import { apiErrorMessage, apiFetch, listLoadError } from '../../lib/api';
import { UFS, type ResetSenhaResponse } from '../../types/api';
import { Field, SelectField } from '../../fields';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { DataTable, type DataTableColumn } from '../../ui/DataTable';
import { EmptyState } from '../../ui/EmptyState';
import { Input } from '../../ui/Input';
import { useToast } from '../../ui/Toast';
import { useCurrentOffice, type Office, type Vinculo } from '../../contexts/OfficeContext';

interface FormValues { login: string; nome: string; role: string; password: string; oab_numero: string; oab_uf: string }
const VAZIO: FormValues = { login: '', nome: '', role: 'advogado', password: '', oab_numero: '', oab_uf: '' };
const UF_OPTIONS = UFS.map((uf) => ({ value: uf, label: uf }));
const ROLE_OPTIONS = [
  { value: 'advogado', label: 'advogado' },
  { value: 'assistente', label: 'assistente' },
  { value: 'admin', label: 'admin' },
];

/** Resposta do POST /users: o usuário criado e o vínculo feito junto (ou null). */
interface UserCriado extends UserOut { vinculo: Vinculo | null }

/** Corpo do POST /users: o papel advogado/assistente leva o escritório atual, se houver. */
const criarBody = (v: FormValues, office: Office | null) => {
  const body: Record<string, string> = { login: v.login, nome: v.nome, role: v.role, password: v.password };
  if (office && v.role !== 'admin') body.escritorio_id = office.escritorio_id;
  if (v.role === 'advogado') { body.oab_numero = v.oab_numero; body.oab_uf = v.oab_uf; }
  return body;
};

/** Diz, sob o formulário, onde o novo usuário vai ficar. */
const notaVinculo = (role: string, office: Office | null) => {
  if (role === 'admin') return 'O usuário será criado sem vínculo. Administradores não recebem vínculo.';
  if (!office) return 'Sem escritório ativo: o usuário será criado sem vínculo.';
  return `O usuário será vinculado ao escritório ${office.nome_fantasia}.`;
};

const ENDPOINT = '/users';
const FILTERS = ['busca'] as const;
type Filtros = EntityListFilters<(typeof FILTERS)[number]>;

const selectUsers = (body: { users: UserOut[] }) => body.users;

/** Busca sem diferenciar maiúsculas no login ou no nome. */
const matchesUser = (u: UserOut, { busca }: Filtros) => {
  const q = busca.trim().toLowerCase();
  return !q || u.login.toLowerCase().includes(q) || u.nome.toLowerCase().includes(q);
};

export const AdminUsuarios: React.FC = () => {
  const qc = useQueryClient();
  const toast = useToast();
  const { currentOffice } = useCurrentOffice();
  const [senhaTemp, setSenhaTemp] = useState<{ login: string; senha: string } | null>(null);
  const form = useForm<FormValues>({ defaultValues: VAZIO });
  const { handleSubmit, reset, control } = form;
  const role = useWatch({ control, name: 'role' });

  const list = useEntityList({ endpoint: ENDPOINT, filters: FILTERS, selectRows: selectUsers, mode: 'client', matches: matchesUser });
  const [filtros, setFiltros] = useState<Filtros>(list.filters);
  useEffect(() => setFiltros(list.filters), [list.filters]);
  const refetchUsers = () => {
    void qc.invalidateQueries({ queryKey: ['entity-list', ENDPOINT] });
    void qc.invalidateQueries({ queryKey: ['users'] });
  };

  /** O novo usuário pode ter ganho um vínculo: a lista de Vínculos (/vinculos/me, /vinculos/escritorio/...) fica velha. */
  const refetchVinculos = () => {
    void qc.invalidateQueries({ queryKey: ['vinculos'] });
    void qc.invalidateQueries({
      predicate: ({ queryKey }) => queryKey[0] === 'entity-list' && String(queryKey[1]).startsWith('/vinculos'),
    });
  };

  const criar = useMutation({
    mutationFn: ({ v, office }: { v: FormValues; office: Office | null }) =>
      apiFetch<UserCriado>('/users', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(criarBody(v, office)) }),
    onSuccess: (r, { office }) => {
      toast.success(r?.vinculo && office ? `Usuário criado e vinculado a ${office.nome_fantasia}.` : 'Usuário criado.');
      reset();
      refetchUsers();
      refetchVinculos();
    },
    onError: (e) => toast.error(apiErrorMessage(e, 'Erro na operação.')),
  });
  const desativar = useMutation({
    mutationFn: (u: UserOut) => apiFetch(`/users/${encodeURIComponent(u.user_id)}/desativar`, { method: 'PATCH' }),
    onSuccess: () => { toast.success('Usuário desativado.'); refetchUsers(); },
    onError: (e) => toast.error(apiErrorMessage(e, 'Erro na operação.')),
  });
  const resetar = useMutation({
    mutationFn: (u: UserOut) => apiFetch<ResetSenhaResponse>(`/users/${encodeURIComponent(u.user_id)}/resetar-senha`, { method: 'POST' }),
    onSuccess: (r) => { setSenhaTemp({ login: r.login, senha: r.senha_temporaria }); refetchUsers(); },
    onError: (e) => toast.error(apiErrorMessage(e, 'Erro na operação.')),
  });

  const columns: DataTableColumn<UserOut>[] = [
    { header: 'Login', cell: (u) => u.login },
    { header: 'Nome', cell: (u) => u.nome },
    { header: 'Papel', cell: (u) => u.role },
    {
      header: 'Situação',
      cell: (u) => <Badge tone={u.ativo ? 'success' : 'neutral'}>{u.ativo ? 'Ativo' : 'Inativo'}</Badge>,
    },
    {
      header: 'Ações',
      cell: (u) => (
        <div className="flex gap-2">
          <Button type="button" variant="ghost" onClick={() => desativar.mutate(u)}>Desativar</Button>
          <Button type="button" variant="ghost" onClick={() => resetar.mutate(u)}>Resetar senha</Button>
        </div>
      ),
    },
  ];

  return (
    <section className="p-6 space-y-4">
      <h1 className="text-2xl font-bold text-primary">Usuários</h1>
      {senhaTemp && (
        <div role="status" className="border-2 border-warning bg-warning/10 p-3 rounded">
          <p className="font-bold">Senha temporária para {senhaTemp.login} (exibida uma única vez):</p>
          <p className="text-xl font-mono">{senhaTemp.senha}</p>
          <button onClick={() => setSenhaTemp(null)} className="underline">Ocultar</button>
        </div>
      )}
      <FormProvider {...form}>
        <form noValidate onSubmit={handleSubmit((v) => criar.mutate({ v, office: currentOffice }))} className="flex flex-wrap gap-2 items-end">
          <Field name="login" label="Login" required autoComplete="off" />
          <Field name="nome" label="Nome" required />
          <SelectField name="role" label="Papel" options={ROLE_OPTIONS} />
          <Field name="password" label="Senha" type="password" required autoComplete="new-password" />
          {role === 'advogado' && (
            <>
              <Field name="oab_numero" label="OAB nº" required maxLength={20} />
              <SelectField name="oab_uf" label="UF da OAB" required options={UF_OPTIONS} placeholder="Selecione" />
            </>
          )}
          <button type="submit" className="bg-primary text-on-primary px-3 py-1 rounded">Criar</button>
        </form>
        <p className="text-sm text-muted">
          {notaVinculo(role, currentOffice)}
        </p>
      </FormProvider>
      <form
        onSubmit={(e) => { e.preventDefault(); list.setFilters(filtros); }}
        className="flex flex-wrap items-end gap-4"
        aria-label="Filtros"
      >
        <Input id="usuarios-busca" label="Filtrar usuários" placeholder="Login ou nome"
               value={filtros.busca} onChange={(e) => setFiltros({ ...filtros, busca: e.target.value })} />
        <Button type="submit" variant="primary">Filtrar</Button>
      </form>
      <DataTable
        ariaLabel="Usuários"
        columns={columns}
        rows={list.rows}
        rowKey={(u) => u.user_id}
        isLoading={list.isLoading}
        error={list.error ? listLoadError(list.error, 'usuários') : null}
        emptyState={<EmptyState title="Nenhum usuário encontrado." />}
        pagination={{ page: list.page, pageCount: list.pageCount, total: list.total, onPageChange: list.setPage }}
      />
    </section>
  );
};
