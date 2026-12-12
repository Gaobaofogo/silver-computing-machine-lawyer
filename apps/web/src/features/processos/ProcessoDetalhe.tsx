/**
 * ProcessoDetalhe — página de detalhe do Processo (ADR-0001, ADR-0007).
 *
 * A interface é só o id da rota: a página busca o Processo e as Movimentações
 * e faz as próprias escritas (editar, arquivar, excluir, registrar movimento)
 * com TanStack Query.
 *
 * RBAC (ADR-0007, matriz):
 *   - editar: todos; `valor_causa` só advogado e admin (ver e alterar).
 *   - arquivar e excluir: advogado e admin.
 *   - registrar movimento: todos.
 *   - Gerenciar usuários: admin.
 */
import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../auth/useAuth';
import { apiErrorMessage, apiFetch, ApiError } from '../../lib/api';
import { AREA_LABELS, RITO_LABELS } from '../../types/api';
import { processoStatusLabel, processoStatusTone } from './processoStatus';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { DescriptionList, DetailView } from '../../ui/DescriptionList';
import { Tabs } from '../../ui/Tabs';
import { useToast } from '../../ui/Toast';
import { useConfirm } from '../../ui/useConfirm';
import { EditarProcessoModal } from './EditarProcessoModal';
import { RegistrarMovimentoModal } from './RegistrarMovimentoModal';
import { putBody, type ProcessoDetalheData, type ProcessoPutBody } from './processoDetalheData';

interface Movimento {
  movimento_id: string;
  processo_id: string;
  data_movimento: string;
  tipo: string;
  descricao?: string | null;
  status_novo?: string | null;
}

const StatusBadge: React.FC<{ value?: string | null }> = ({ value }) =>
  value ? <Badge tone={processoStatusTone(value)}>{processoStatusLabel(value)}</Badge> : null;

const money = (v: string | null) =>
  v == null ? null : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const label = <K extends string>(labels: Record<K, string>, v: string) => labels[v as K] ?? v;

const processoKey = (id: string) => ['processo', id] as const;
const movimentosKey = (id: string) => ['movimentos', { processo_id: id }] as const;

export const ProcessoDetalhe: React.FC<{ id: string }> = ({ id }) => {
  const { user } = useAuth();
  const role = user?.role ?? '';
  const podeValorCausa = role === 'advogado' || role === 'admin';
  const podeArquivarExcluir = podeValorCausa;
  const podeGerenciarUsuarios = role === 'admin';

  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const qc = useQueryClient();
  const [editando, setEditando] = useState(false);
  const [registrando, setRegistrando] = useState(false);

  const processoQuery = useQuery({
    queryKey: processoKey(id),
    queryFn: async () =>
      (await apiFetch<{ processo: ProcessoDetalheData }>(`/processos/${encodeURIComponent(id)}`)).processo,
  });
  const processo = processoQuery.data;

  const atualizar = useMutation({
    mutationFn: (body: ProcessoPutBody) =>
      apiFetch<{ processo: ProcessoDetalheData }>(`/processos/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
    onSuccess: async (resp) => {
      qc.setQueryData(processoKey(id), resp.processo);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['processos'] }),
        qc.invalidateQueries({ queryKey: ['entity-list', '/processos'] }),
      ]);
    },
  });

  const excluir = useMutation({
    mutationFn: () => apiFetch(`/processos/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.removeQueries({ queryKey: processoKey(id) });
      void qc.invalidateQueries({ queryKey: ['processos'] });
      void qc.invalidateQueries({ queryKey: ['entity-list', '/processos'] });
      toast.success('Processo excluído.');
      navigate('/processos', { replace: true });
    },
    onError: (err) => toast.error(apiErrorMessage(err, 'Erro ao excluir processo.')),
  });

  const handleArquivar = () => {
    if (!processo) return;
    atualizar.mutate(putBody(processo, { status: 'Arquivado' }), {
      onSuccess: () => toast.success('Processo arquivado.'),
      onError: (err) => toast.error(apiErrorMessage(err, 'Erro ao arquivar processo.')),
    });
  };

  const handleExcluir = async () => {
    const ok = await confirm({
      title: 'Excluir processo?',
      description: 'O processo e seus movimentos deixarão de aparecer no escritório.',
      confirmLabel: 'Excluir',
      destructive: true,
    });
    if (ok) excluir.mutate();
  };

  const erro = processoQuery.error
    ? (processoQuery.error instanceof ApiError && processoQuery.error.status !== 404
      ? `Erro na API (${processoQuery.error.status}).`
      : 'Processo não encontrado.')
    : null;

  return (
    <DetailView
      label="Detalhe do Processo"
      title={processo ? (processo.numero_processo || 'Processo sem número') : null}
      isLoading={!processo}
      loadingText="Carregando processo…"
      error={erro}
    >
      {processo && (
        <>
          <section aria-label="Ações" className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={() => setEditando(true)}>Editar</Button>
            {podeArquivarExcluir && (
              <Button type="button" variant="outline" disabled={atualizar.isPending} onClick={handleArquivar}>
                Arquivar administrativamente
              </Button>
            )}
            {podeArquivarExcluir && (
              <Button type="button" variant="outline" className="border-error text-error" disabled={excluir.isPending} onClick={handleExcluir}>
                Excluir processo
              </Button>
            )}
            {podeGerenciarUsuarios && (
              <Link to="/admin/usuarios"
                    className="rounded border border-border px-3 py-2 text-sm text-primary hover:bg-surface">
                Gerenciar usuários
              </Link>
            )}
          </section>

          <Tabs
            label="Seções do processo"
            tabs={[
              {
                id: 'dados',
                label: 'Dados gerais',
                content: (
                  <DescriptionList
                    items={[
                      { term: 'Status', value: <StatusBadge value={processo.status} />, testId: 'status' },
                      { term: 'Área', value: label(AREA_LABELS, processo.id_area), testId: 'area' },
                      { term: 'Rito', value: label(RITO_LABELS, processo.id_rito), testId: 'rito' },
                      { term: 'Data de autuação', value: processo.data_autua, testId: 'data_autua' },
                      ...(podeValorCausa
                        ? [{ term: 'Valor da causa', value: money(processo.valor_causa), testId: 'valor_causa' }]
                        : []),
                      { term: 'Observação', value: processo.observacao, fullWidth: true, testId: 'observacao' },
                    ]}
                  />
                ),
              },
              {
                id: 'movimentacoes',
                label: 'Movimentações',
                content: <Movimentacoes processoId={id} onRegistrar={() => setRegistrando(true)} />,
              },
            ]}
          />

          {editando && (
            <EditarProcessoModal
              processo={processo}
              podeValorCausa={podeValorCausa}
              pending={atualizar.isPending}
              onClose={() => setEditando(false)}
              onSubmit={(body) =>
                atualizar.mutate(body, {
                  onSuccess: () => {
                    setEditando(false);
                    toast.success('Processo atualizado.');
                  },
                  onError: (err) => toast.error(apiErrorMessage(err, 'Erro ao salvar processo.')),
                })}
            />
          )}
          {registrando && (
            <RegistrarMovimentoModal processoId={id} status={processo.status} podeArquivar={podeArquivarExcluir}
                                     onClose={() => setRegistrando(false)} />
          )}
        </>
      )}
    </DetailView>
  );
};

const Movimentacoes: React.FC<{ processoId: string; onRegistrar: () => void }> = ({ processoId, onRegistrar }) => {
  const { data, isLoading, error } = useQuery({
    queryKey: movimentosKey(processoId),
    queryFn: async () =>
      (await apiFetch<{ movimentos: Movimento[] }>(`/movimentos?processo_id=${encodeURIComponent(processoId)}`))
        .movimentos ?? [],
  });
  const ordenados = (data ?? []).slice().sort((a, b) => a.data_movimento.localeCompare(b.data_movimento));

  return (
    <div className="space-y-3">
      <Button type="button" variant="primary" onClick={onRegistrar}>Registrar movimento</Button>
      {error && <p role="alert" className="text-sm text-error">Erro ao carregar movimentos.</p>}
      {isLoading && <p className="text-sm text-muted">Carregando movimentos…</p>}
      {!isLoading && !error && (
        <ol aria-label="Linha do tempo de movimentos" className="space-y-3 border-l-2 border-border pl-4">
          {ordenados.map((m) => (
            <li key={m.movimento_id} className="relative pl-2">
              <span aria-hidden className="absolute -left-[1.1rem] top-1 h-3 w-3 rounded-full bg-muted" />
              <div className="text-xs text-muted">{m.data_movimento}</div>
              <div className="font-semibold">{m.tipo}</div>
              {m.descricao && <p className="text-sm text-secondary">{m.descricao}</p>}
              {m.status_novo && <div><StatusBadge value={m.status_novo} /></div>}
            </li>
          ))}
          {ordenados.length === 0 && <li className="text-sm text-muted">Sem movimentos registrados ainda.</li>}
        </ol>
      )}
    </div>
  );
};
