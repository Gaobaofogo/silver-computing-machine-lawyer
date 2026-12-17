import React, { useCallback, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEntityList, type EntityListFilters } from '../../hooks/useEntityList';
import type { UserOut } from './useUsers';
import { apiErrorMessage, apiFetch, listLoadError } from '../../lib/api';
import { formatDate, VINCULO_PAPEL_LABEL } from '../../lib/format';
import { useCurrentOffice, type Vinculo } from '../../contexts/OfficeContext';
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
import { NovoUsuarioModal } from './NovoUsuarioModal';
import { VincularUsuarioModal } from './VincularUsuarioModal';
import { useVinculosEscritorio } from './useVinculosEscritorio';

const ENDPOINT = '/users';
const FILTERS = ['busca', 'vinculo'] as const;
type Filtros = EntityListFilters<(typeof FILTERS)[number]>;

const SEM_ESCRITORIO = 'Sem escritório ativo: vincule-se a um escritório para gerenciar vínculos.';

/** Valores do filtro "Neste escritório" (chave `vinculo` do endereço); qualquer outro é "Todos". */
const FILTROS_VINCULO: ReadonlyArray<{ value: string; label: string; aceita: (v: Vinculo | undefined) => boolean }> = [
  { value: 'vinculados', label: 'Vinculados', aceita: (v) => v !== undefined },
  { value: 'advogado', label: VINCULO_PAPEL_LABEL.advogado, aceita: (v) => v?.role === 'advogado' },
  { value: 'assistente', label: VINCULO_PAPEL_LABEL.assistente, aceita: (v) => v?.role === 'assistente' },
  { value: 'sem', label: 'Sem vínculo', aceita: (v) => v === undefined },
];
const filtroVinculoDe = (value: string) => FILTROS_VINCULO.find((f) => f.value === value);

const selectUsers = (body: { users: UserOut[] }) => body.users;

/** Busca sem diferenciar maiúsculas no login ou no nome. */
const matchesBusca = (u: UserOut, busca: string) => {
  const q = busca.trim().toLowerCase();
  return !q || u.login.toLowerCase().includes(q) || u.nome.toLowerCase().includes(q);
};

export const AdminUsuarios: React.FC = () => {
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const [senhaTemp, setSenhaTemp] = useState<{ login: string; senha: string } | null>(null);
  const [novoAberto, setNovoAberto] = useState(false);
  const [vinculando, setVinculando] = useState<UserOut | null>(null);

  const { currentOffice } = useCurrentOffice();
  const vinculos = useVinculosEscritorio(currentOffice?.escritorio_id ?? null);

  const { status: vinculosStatus, vinculoDe } = vinculos;
  const matchesUser = useCallback((u: UserOut, { busca, vinculo }: Filtros) => {
    if (!matchesBusca(u, busca)) return false;
    const filtro = filtroVinculoDe(vinculo);
    if (!filtro || vinculosStatus === 'sem-escritorio') return true;
    return vinculosStatus === 'pronto' && filtro.aceita(vinculoDe(u.user_id));
  }, [vinculosStatus, vinculoDe]);
  const list = useEntityList({ endpoint: ENDPOINT, filters: FILTERS, selectRows: selectUsers, mode: 'client', matches: matchesUser });
  const filtroVinculo = (vinculos.status !== 'sem-escritorio' && filtroVinculoDe(list.filters.vinculo)?.value) || '';
  // Com o filtro ativo as linhas dependem dos Vínculos: sem eles, a tabela mostra o carregamento ou o erro.
  const vinculosError = filtroVinculo && vinculos.status === 'erro' ? listLoadError(vinculos.error, 'vínculos') : null;
  const refetchUsers = () => {
    void qc.invalidateQueries({ queryKey: ['entity-list', ENDPOINT] });
    void qc.invalidateQueries({ queryKey: ['users'] });
  };
  const onUsuarioCriado = (vinculo: Vinculo | null) => {
    // O Vínculo primeiro: a linha nova já aparece vinculada.
    if (vinculo) vinculos.onCriado(vinculo);
    refetchUsers();
    setNovoAberto(false);
  };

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

  const nesteEscritorio = (u: UserOut) => {
    if (vinculos.status === 'carregando') return <span className="text-muted">Carregando…</span>;
    if (vinculos.status !== 'pronto') return '—';
    const vinculo = vinculos.vinculoDe(u.user_id);
    if (!vinculo) return <span className="text-muted">Sem vínculo</span>;
    return (
      <>
        <div>{VINCULO_PAPEL_LABEL[vinculo.role]}</div>
        {vinculo.created_at && <div className="text-xs text-muted">desde {formatDate(vinculo.created_at)}</div>}
      </>
    );
  };
  const acaoDeVinculo = (u: UserOut) => {
    if (vinculos.status !== 'pronto') return null;
    const vinculo = vinculos.vinculoDe(u.user_id);
    return vinculo
      ? <Button type="button" variant="danger" disabled={remover.isPending} onClick={() => void pedirRemocao(u, vinculo)}>Remover vínculo</Button>
      : <Button type="button" variant="ghost" onClick={() => setVinculando(u)}>Vincular</Button>;
  };

  const remover = useMutation({
    mutationFn: (v: Vinculo) => apiFetch(`/vinculos/${encodeURIComponent(v.vinculo_id)}`, { method: 'DELETE' }),
    onSuccess: (_r, v) => { toast.success('Vínculo removido.'); vinculos.onRemovido(v); },
    onError: (e) => toast.error(apiErrorMessage(e, 'Erro na operação.')),
  });
  const pedirRemocao = async (u: UserOut, vinculo: Vinculo) => {
    const ok = await confirm({
      title: 'Remover vínculo?',
      description: <>{u.nome} ({u.login}) perderá o acesso ao escritório <strong>{currentOffice?.nome_fantasia}</strong>.</>,
      confirmLabel: 'Remover',
      destructive: true,
    });
    if (ok) remover.mutate(vinculo);
  };

  const columns: DataTableColumn<UserOut>[] = [
    { header: 'Login', cell: (u) => u.login },
    { header: 'Nome', cell: (u) => u.nome },
    { header: 'Papel', cell: (u) => u.role },
    {
      header: 'Situação',
      cell: (u) => <Badge tone={u.ativo ? 'success' : 'neutral'}>{u.ativo ? 'Ativo' : 'Inativo'}</Badge>,
    },
    { header: 'Neste escritório', cell: nesteEscritorio, className: 'whitespace-nowrap' },
    {
      header: 'Ações',
      cell: (u) => (
        <div className="flex gap-2">
          {acaoDeVinculo(u)}
          <Button type="button" variant="ghost" onClick={() => desativar.mutate(u)}>Desativar</Button>
          <Button type="button" variant="ghost" onClick={() => resetar.mutate(u)}>Resetar senha</Button>
        </div>
      ),
    },
  ];

  return (
    <section className="p-6 space-y-4">
      <h1 className="text-2xl font-bold text-primary">Usuários</h1>
      <p className="text-sm">
        {currentOffice
          ? <>Os vínculos são do escritório <strong>{currentOffice.nome_fantasia}</strong>.</>
          : SEM_ESCRITORIO}
      </p>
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
          <select className={controlClass} value={filtroVinculo} disabled={vinculos.status === 'sem-escritorio'}
                  onChange={(e) => list.setFilters({ vinculo: e.target.value }, { replace: true })}>
            <option value="">Todos</option>
            {FILTROS_VINCULO.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <ClearFiltersButton onClick={list.clearFilters} />
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="primary" onClick={() => setNovoAberto(true)}>Novo Usuário</Button>
      </div>
      {vinculos.status === 'erro' && (
        <p role="alert" className="text-error text-sm p-2 bg-error/10 border border-error/30 rounded">Erro ao carregar vínculos.</p>
      )}
      <DataTable
        ariaLabel="Usuários"
        columns={columns}
        rows={list.rows}
        rowKey={(u) => u.user_id}
        isLoading={list.isLoading || (filtroVinculo !== '' && vinculos.status === 'carregando')}
        error={list.error ? listLoadError(list.error, 'usuários') : vinculosError}
        emptyState={<EmptyState title="Nenhum usuário encontrado." />}
        pagination={{ page: list.page, pageCount: list.pageCount, total: list.total, onPageChange: list.setPage }}
      />
      {novoAberto && <NovoUsuarioModal onSuccess={onUsuarioCriado} onCancel={() => setNovoAberto(false)} />}
      {vinculando && currentOffice && (
        <VincularUsuarioModal
          user={vinculando}
          office={currentOffice}
          onSuccess={(vinculo) => { setVinculando(null); vinculos.onCriado(vinculo); }}
          onCancel={() => setVinculando(null)}
        />
      )}
    </section>
  );
};
