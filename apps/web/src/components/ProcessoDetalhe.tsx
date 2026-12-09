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
import { FormProvider, useForm } from 'react-hook-form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../hooks/useAuth';
import { apiErrorMessage, apiFetch, ApiError } from '../lib/api';
import { formatMoeda, parseMoeda } from '../lib/masks';
import { Area, AREA_LABELS, Rito, RITO_LABELS } from '../types/api';
import { Field, SelectField, TextareaField, minLength, type Mask } from '../fields';
import { Badge, type BadgeTone } from './ui/Badge';
import { Button } from './ui/Button';
import { DescriptionList, DetailView } from './ui/DescriptionList';
import { Modal } from './ui/Modal';
import { Tabs } from './ui/Tabs';
import { useToast } from './ui/Toast';
import { useConfirm } from './ui/useConfirm';

/** Processo como `GET /processos/{id}` devolve. */
interface ProcessoDetalheData {
  processo_id: string;
  id_cliente: string;
  id_reclamado: string;
  numero_processo: string | null;
  data_autua: string | null;
  valor_causa: string | null;
  id_area: string;
  id_rito: string;
  status: string;
  observacao: string | null;
}

/** Corpo de `PUT /processos/{id}`: o backend substitui o Processo inteiro. */
type ProcessoPutBody = Omit<ProcessoDetalheData, 'processo_id'>;

interface Movimento {
  movimento_id: string;
  processo_id: string;
  data_movimento: string;
  tipo: string;
  descricao?: string | null;
  status_novo?: string | null;
}

// TODO(ticket 14): trocar pelo mapeamento único de StatusProcesso (processoStatus.ts).
const STATUS_TONE: Record<string, BadgeTone> = {
  Cadastrado: 'info',
  'Em Andamento': 'warning',
  Concluido: 'success',
  Arquivado: 'neutral',
};
const StatusBadge: React.FC<{ value?: string | null }> = ({ value }) =>
  value ? <Badge tone={STATUS_TONE[value] ?? 'neutral'}>{value}</Badge> : null;

const CNJ_REGEX = /^\d{7}-\d{2}\.\d{4}\.\d{1}\.\d{2}\.\d{4}$/;
const OBS_MAX = 2000;
const AREA_OPTIONS = Object.values(Area).map((a) => ({ value: a, label: AREA_LABELS[a] }));
const RITO_OPTIONS = Object.values(Rito).map((r) => ({ value: r, label: RITO_LABELS[r] }));
const moeda: Mask = { format: formatMoeda, validate: () => true, placeholder: 'R$ 0,00', inputMode: 'numeric' };

const validarCnj = (v: string) => !v.trim() || CNJ_REGEX.test(v.trim())
  || 'Número do processo deve seguir o padrão CNJ (NNNNNNN-DD.AAAA.J.TR.OOOO) ou ficar vazio.';

const money = (v: string | null) =>
  v == null ? null : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const label = <K extends string>(labels: Record<K, string>, v: string) => labels[v as K] ?? v;
const hoje = () => new Date().toISOString().slice(0, 10);

const putBody = (p: ProcessoDetalheData, changes: Partial<ProcessoPutBody> = {}): ProcessoPutBody => ({
  id_cliente: p.id_cliente,
  id_reclamado: p.id_reclamado,
  numero_processo: p.numero_processo,
  data_autua: p.data_autua,
  valor_causa: p.valor_causa,
  id_area: p.id_area,
  id_rito: p.id_rito,
  status: p.status,
  observacao: p.observacao,
  ...changes,
});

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
      await qc.invalidateQueries({ queryKey: ['processos'] });
    },
  });

  const excluir = useMutation({
    mutationFn: () => apiFetch(`/processos/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.removeQueries({ queryKey: processoKey(id) });
      void qc.invalidateQueries({ queryKey: ['processos'] });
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
            <RegistrarMovimentoModal processoId={id} onClose={() => setRegistrando(false)} />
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

interface EditarForm {
  numero_processo: string;
  id_area: string;
  id_rito: string;
  data_autua: string;
  valor_causa: string;
  observacao: string;
}

const EDIT_FORM_ID = 'editar-processo-form';

const EditarProcessoModal: React.FC<{
  processo: ProcessoDetalheData;
  podeValorCausa: boolean;
  pending: boolean;
  onClose: () => void;
  onSubmit: (body: ProcessoPutBody) => void;
}> = ({ processo, podeValorCausa, pending, onClose, onSubmit }) => {
  const form = useForm<EditarForm>({
    defaultValues: {
      numero_processo: processo.numero_processo ?? '',
      id_area: processo.id_area,
      id_rito: processo.id_rito,
      data_autua: processo.data_autua ?? '',
      valor_causa: processo.valor_causa ? formatMoeda(Number(processo.valor_causa).toFixed(2)) : '',
      observacao: processo.observacao ?? '',
    },
  });

  const submit = (v: EditarForm) => {
    if (pending) return;
    onSubmit(putBody(processo, {
      numero_processo: v.numero_processo.trim() || null,
      id_area: v.id_area,
      id_rito: v.id_rito,
      data_autua: v.data_autua || null,
      // O backend exige valor_causa no PUT; quem não pode alterá-lo reenvia o atual.
      valor_causa: podeValorCausa ? (parseMoeda(v.valor_causa) || '0.00') : processo.valor_causa,
      observacao: v.observacao.trim() || null,
    }));
  };

  return (
    <Modal
      open
      onClose={onClose}
      closeDisabled={pending}
      title="Editar processo"
      footer={
        <>
          <Button type="button" variant="outline" disabled={pending} onClick={onClose}>Cancelar</Button>
          <Button type="submit" form={EDIT_FORM_ID} variant="primary" disabled={pending} aria-busy={pending}>
            {pending ? 'Salvando…' : 'Salvar'}
          </Button>
        </>
      }
    >
      <FormProvider {...form}>
        <form id={EDIT_FORM_ID} aria-label="Editar processo" noValidate onSubmit={form.handleSubmit(submit)}
              className="space-y-3">
          <Field name="numero_processo" id="editar-processo-numero" label="Número do processo (CNJ)"
                 maxLength={25} placeholder="1234567-89.2026.1.23.4567" rules={{ validate: validarCnj }} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <SelectField name="id_area" id="editar-processo-area" label="Área" required options={AREA_OPTIONS} />
            <SelectField name="id_rito" id="editar-processo-rito" label="Rito" required options={RITO_OPTIONS} />
            <Field name="data_autua" id="editar-processo-data" label="Data de autuação" type="date" />
            {podeValorCausa && (
              <Field name="valor_causa" id="editar-processo-valor" label="Valor da causa (R$)" mask={moeda} />
            )}
          </div>
          <TextareaField name="observacao" id="editar-processo-observacao" label="Observação" rows={3}
                         maxLength={OBS_MAX} rules={{ minLength: minLength('Observação', 2) }} />
        </form>
      </FormProvider>
    </Modal>
  );
};

interface MovimentoForm {
  data_movimento: string;
  tipo: string;
  descricao: string;
}

const MOV_FORM_ID = 'registrar-movimento-form';

const RegistrarMovimentoModal: React.FC<{ processoId: string; onClose: () => void }> = ({ processoId, onClose }) => {
  const toast = useToast();
  const qc = useQueryClient();
  const form = useForm<MovimentoForm>({ defaultValues: { data_movimento: hoje(), tipo: '', descricao: '' } });

  const registrar = useMutation({
    mutationFn: (body: Record<string, string>) =>
      apiFetch('/movimentos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['movimentos'] });
      toast.success('Movimento registrado.');
      onClose();
    },
    onError: (err) => toast.error(apiErrorMessage(err, 'Erro ao registrar movimento.')),
  });
  const pending = registrar.isPending;

  const submit = (v: MovimentoForm) => {
    if (pending) return;
    registrar.mutate({
      processo_id: processoId,
      data_movimento: v.data_movimento,
      tipo: v.tipo.trim(),
      ...(v.descricao.trim() ? { descricao: v.descricao.trim() } : {}),
    });
  };

  return (
    <Modal
      open
      onClose={onClose}
      closeDisabled={pending}
      title="Registrar movimento"
      footer={
        <>
          <Button type="button" variant="outline" disabled={pending} onClick={onClose}>Cancelar</Button>
          <Button type="submit" form={MOV_FORM_ID} variant="primary" disabled={pending} aria-busy={pending}>
            {pending ? 'Salvando…' : 'Salvar'}
          </Button>
        </>
      }
    >
      <FormProvider {...form}>
        <form id={MOV_FORM_ID} aria-label="Registrar movimento" noValidate onSubmit={form.handleSubmit(submit)}
              className="space-y-3">
          <Field name="data_movimento" id="movimento-data" label="Data" type="date" required />
          <Field name="tipo" id="movimento-tipo" label="Tipo" required maxLength={50}
                 rules={{ minLength: minLength('Tipo', 2) }} />
          <TextareaField name="descricao" id="movimento-descricao" label="Descrição" rows={3}
                         maxLength={2000} rules={{ minLength: minLength('Descrição', 2) }} />
        </form>
      </FormProvider>
    </Modal>
  );
};
