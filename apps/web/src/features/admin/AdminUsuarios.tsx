import React, { useCallback, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEntityList, type EntityListFilters } from '../../hooks/useEntityList';
import type { UserOut } from './useUsers';
import { apiErrorMessage, apiFetch, listLoadError } from '../../lib/api';
import { formatDate, VINCULO_PAPEL_LABEL, VINCULO_PAPEL_OPTIONS } from '../../lib/format';
import type { Vinculo } from '../../contexts/OfficeContext';
import type { ResetSenhaResponse } from '../../types/api';
import { controlClass } from '../../fields';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { ClearFiltersButton } from '../../ui/ClearFiltersButton';
import { DataTable, type DataTableColumn } from '../../ui/DataTable';
import { EmptyState } from '../../ui/EmptyState';
import { Input } from '../../ui/Input';
import { useToast } from '../../ui/Toast';
import { useConfirm } from '../../ui/useConfirm';
import { OfficeName, useActiveOffice } from './activeOffice';
import { NovoUsuarioModal } from './NovoUsuarioModal';
import { OabsModal } from './OabsModal';
import { VincularUsuarioModal } from './VincularUsuarioModal';
import { useVinculosEscritorio } from './useVinculosEscritorio';

const ENDPOINT = '/users';
const FILTERS = ['busca', 'vinculo'] as const;
type Filtros = EntityListFilters<(typeof FILTERS)[number]>;

const NO_OFFICE_NOTE = 'Sem escritório ativo: vincule-se a um escritório para gerenciar vínculos.';
const NO_OFFICE_NOTE_ID = 'usuarios-sem-escritorio';

/** Valores do filtro "Neste escritório" (chave `vinculo` do endereço); qualquer outro é "Todos". */
const VINCULO_FILTERS: ReadonlyArray<{ value: string; label: string; accepts: (v: Vinculo | undefined) => boolean }> = [
  { value: 'vinculados', label: 'Vinculados', accepts: (v) => v !== undefined },
  ...VINCULO_PAPEL_OPTIONS.map(({ value, label }) => ({ value, label, accepts: (v: Vinculo | undefined) => v?.role === value })),
  { value: 'sem', label: 'Sem vínculo', accepts: (v) => v === undefined },
];
const findVinculoFilter = (value: string) => VINCULO_FILTERS.find((f) => f.value === value);

const selectUsers = (body: { users: UserOut[] }) => body.users;

/** Busca sem diferenciar maiúsculas no login ou no nome. */
const matchesSearch = (u: UserOut, busca: string) => {
  const q = busca.trim().toLowerCase();
  return !q || u.login.toLowerCase().includes(q) || u.nome.toLowerCase().includes(q);
};

const hasOab = (u: UserOut) => Boolean(u.oab_numero) || (u.oabs_suplementares ?? []).length > 0;
const OAB_WARNING = 'Processos encontrados só pela OAB desta pessoa deixarão de receber publicações.';

export const AdminUsuarios: React.FC = () => {
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const [senhaTemp, setSenhaTemp] = useState<{ login: string; senha: string } | null>(null);
  const [novoAberto, setNovoAberto] = useState(false);
  const [linkingUser, setLinkingUser] = useState<UserOut | null>(null);
  const [oabsUser, setOabsUser] = useState<UserOut | null>(null);

  const office = useActiveOffice();
  const vinculos = useVinculosEscritorio(office?.id ?? null);

  const { status: vinculosStatus, vinculoOf } = vinculos;
  const matchesUser = useCallback((u: UserOut, { busca, vinculo }: Filtros) => {
    if (!matchesSearch(u, busca)) return false;
    const filter = findVinculoFilter(vinculo);
    if (!filter || vinculosStatus === 'no-office') return true;
    return vinculosStatus === 'ready' ? filter.accepts(vinculoOf(u.user_id)) : undefined;
  }, [vinculosStatus, vinculoOf]);
  const list = useEntityList({ endpoint: ENDPOINT, filters: FILTERS, selectRows: selectUsers, mode: 'client', matches: matchesUser });
  const vinculoFilter = (vinculos.status !== 'no-office' && findVinculoFilter(list.filters.vinculo)?.value) || '';
  // Com o filtro ativo as linhas dependem dos Vínculos: sem eles, a tabela mostra o carregamento ou o erro.
  const vinculosError = vinculoFilter && vinculos.status === 'error' ? listLoadError(vinculos.error, 'vínculos') : null;
  const refetchUsers = () => {
    void qc.invalidateQueries({ queryKey: ['entity-list', ENDPOINT] });
    void qc.invalidateQueries({ queryKey: ['users'] });
  };
  const onUsuarioCriado = (vinculo: Vinculo) => {
    // O Vínculo primeiro: a linha nova já aparece vinculada.
    vinculos.onCreated(vinculo);
    refetchUsers();
    setNovoAberto(false);
  };

  const desativar = useMutation({
    mutationFn: (u: UserOut) => apiFetch(`/users/${encodeURIComponent(u.user_id)}/desativar`, { method: 'PATCH' }),
    onSuccess: () => { toast.success('Usuário desativado.'); refetchUsers(); },
    onError: (e) => toast.error(apiErrorMessage(e, 'Erro na operação.')),
  });
  const confirmDesativar = async (u: UserOut) => {
    const ok = !hasOab(u) || await confirm({
      title: 'Desativar usuário?',
      description: <>{u.nome} ({u.login}) não poderá mais entrar no sistema. {OAB_WARNING}</>,
      confirmLabel: 'Desativar',
      destructive: true,
    });
    if (ok) desativar.mutate(u);
  };
  const resetar = useMutation({
    mutationFn: (u: UserOut) => apiFetch<ResetSenhaResponse>(`/users/${encodeURIComponent(u.user_id)}/resetar-senha`, { method: 'POST' }),
    onSuccess: (r) => { setSenhaTemp({ login: r.login, senha: r.senha_temporaria }); refetchUsers(); },
    onError: (e) => toast.error(apiErrorMessage(e, 'Erro na operação.')),
  });

  const renderVinculo = (u: UserOut) => {
    if (vinculos.status === 'loading') return <span className="text-muted">Carregando…</span>;
    if (vinculos.status !== 'ready') return '—';
    const vinculo = vinculos.vinculoOf(u.user_id);
    if (!vinculo) return <span className="text-muted">Sem vínculo</span>;
    return (
      <>
        <div>{VINCULO_PAPEL_LABEL[vinculo.role]}</div>
        {vinculo.created_at && <div className="text-xs text-muted">desde {formatDate(vinculo.created_at)}</div>}
      </>
    );
  };
  const renderVinculoAction = (u: UserOut) => {
    if (vinculos.status !== 'ready') return null;
    const vinculo = vinculos.vinculoOf(u.user_id);
    return vinculo
      ? <Button type="button" variant="danger" disabled={removeVinculo.isPending} onClick={() => void confirmRemoval(u, vinculo)}>Remover vínculo</Button>
      : <Button type="button" variant="ghost" onClick={() => setLinkingUser(u)}>Vincular</Button>;
  };

  const removeVinculo = useMutation({
    mutationFn: (v: Vinculo) => apiFetch(`/vinculos/${encodeURIComponent(v.vinculo_id)}`, { method: 'DELETE' }),
    onSuccess: (_r, v) => {
      toast.success('Vínculo removido.');
      vinculos.onRemoved(v);
      // Sem outro Vínculo num Escritório que o admin administra, o usuário sai da lista.
      refetchUsers();
    },
    onError: (e) => toast.error(apiErrorMessage(e, 'Erro na operação.')),
  });
  const confirmRemoval = async (u: UserOut, vinculo: Vinculo) => {
    if (!office) return;
    const ok = await confirm({
      title: 'Remover vínculo?',
      description: <>{u.nome} ({u.login}) perderá o acesso ao escritório <OfficeName office={office} />.{hasOab(u) && ` ${OAB_WARNING}`}</>,
      confirmLabel: 'Remover',
      destructive: true,
    });
    if (ok) removeVinculo.mutate(vinculo);
  };

  const columns: DataTableColumn<UserOut>[] = [
    { header: 'Login', cell: (u) => u.login },
    { header: 'Nome', cell: (u) => u.nome },
    { header: 'Papel', cell: (u) => u.role },
    {
      header: 'Situação',
      cell: (u) => <Badge tone={u.ativo ? 'success' : 'neutral'}>{u.ativo ? 'Ativo' : 'Inativo'}</Badge>,
    },
    { header: 'Neste escritório', cell: renderVinculo, className: 'whitespace-nowrap' },
    {
      header: 'Ações',
      cell: (u) => (
        <div className="flex gap-2">
          {renderVinculoAction(u)}
          <Button type="button" variant="ghost" onClick={() => setOabsUser(u)}>OABs</Button>
          <Button type="button" variant="ghost" onClick={() => void confirmDesativar(u)}>Desativar</Button>
          <Button type="button" variant="ghost" onClick={() => resetar.mutate(u)}>Resetar senha</Button>
        </div>
      ),
    },
  ];

  return (
    <section className="p-6 space-y-4">
      <h1 className="text-2xl font-bold text-primary">Usuários</h1>
      {office && <p className="text-sm">Os vínculos são do escritório <OfficeName office={office} />.</p>}
      {senhaTemp && (
        <div role="status" className="border-2 border-warning bg-warning/10 p-3 rounded">
          <p className="font-bold">Senha temporária para {senhaTemp.login} (exibida uma única vez):</p>
          <p className="text-xl font-mono">{senhaTemp.senha}</p>
          <button onClick={() => setSenhaTemp(null)} className="underline">Ocultar</button>
        </div>
      )}
      <div className="flex flex-wrap gap-4 items-end">
        <Input id="usuarios-busca" label="Filtrar usuários" placeholder="Login ou nome"
               value={list.filters.busca} onChange={(e) => list.setFilters({ busca: e.target.value }, { replace: true })} />
        <label className="flex flex-col text-sm font-medium text-muted">Neste escritório
          <select className={controlClass} value={vinculoFilter} disabled={vinculos.status === 'no-office'}
                  onChange={(e) => list.setFilters({ vinculo: e.target.value }, { replace: true })}>
            <option value="">Todos</option>
            {VINCULO_FILTERS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <ClearFiltersButton onClick={list.clearFilters} />
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        {!office && <p id={NO_OFFICE_NOTE_ID} className="text-sm">{NO_OFFICE_NOTE}</p>}
        <Button type="button" variant="primary" disabled={!office} aria-describedby={office ? undefined : NO_OFFICE_NOTE_ID}
                onClick={() => setNovoAberto(true)}>Novo Usuário</Button>
      </div>
      {vinculos.status === 'error' && (
        <p role="alert" className="text-error text-sm p-2 bg-error/10 border border-error/30 rounded">Erro ao carregar vínculos.</p>
      )}
      <DataTable
        ariaLabel="Usuários"
        columns={columns}
        rows={list.rows}
        rowKey={(u) => u.user_id}
        isLoading={list.isLoading || (vinculoFilter !== '' && vinculos.status === 'loading')}
        error={list.error ? listLoadError(list.error, 'usuários') : vinculosError}
        emptyState={<EmptyState title="Nenhum usuário encontrado." />}
        pagination={{ page: list.page, pageCount: list.pageCount, total: list.total, onPageChange: list.setPage }}
      />
      {novoAberto && office && <NovoUsuarioModal office={office} onSuccess={onUsuarioCriado} onCancel={() => setNovoAberto(false)} />}
      {oabsUser && (
        <OabsModal user={oabsUser} onSuccess={() => { setOabsUser(null); refetchUsers(); }} onCancel={() => setOabsUser(null)} />
      )}
      {linkingUser && office && (
        <VincularUsuarioModal
          user={linkingUser}
          office={office}
          onSuccess={(vinculo) => { setLinkingUser(null); vinculos.onCreated(vinculo); }}
          onCancel={() => setLinkingUser(null)}
        />
      )}
    </section>
  );
};
