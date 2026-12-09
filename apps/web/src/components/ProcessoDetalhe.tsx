/**
 * ProcessoDetalhe — detalhe + linha do tempo de movimentos (ADR-0001, ADR-0007).
 *
 * Dados:
 *   GET /processos/{id} (informacao agregado nas props) +
 *   GET /movimentos?processo_id={id} (timeline cronologica).
 *   POST /movimentos on the submit form (sem reload).
 *
 * RBAC na UI:
 *   - advogado/assistente/admin enxergam "Registrar movimento".
 *   - Excluir processo: admin apenas.
 *   - Arquivar administrativamente: advogado e admin.
 *   - Gerenciar usuarios: admin apenas.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { apiFetch } from '../lib/api';
import type { MovimentosResponse } from '../types/api';
import { useConfirm } from './ui/useConfirm';

export type AreaProcesso = 'Trabalhista' | 'Civel' | 'Previdenciario' | 'Tributario' | 'Penal';
export type RitoProcesso = 'Ordinario' | 'Sumario' | 'Especial';
export type StatusProcesso = 'Cadastrado' | 'Em Andamento' | 'Concluido' | 'Arquivado';

export interface ProcessoDetalheProps {
  id?: string;
  numeroProcesso?: string;
  idArea?: AreaProcesso;
  idRito?: RitoProcesso;
  status?: StatusProcesso;
  valorCausa?: number;
  idCliente?: string;
  idReclamado?: string;
  dataAutua?: string;
  observacao?: string;
}

interface Movimento {
  movimento_id: string;
  processo_id: string;
  data_movimento: string;
  tipo: string;
  descricao?: string | null;
  status_anterior?: string | null;
  status_novo?: string | null;
  created_at?: string | null;
}

const money = (v?: number) =>
  v === undefined ? '—' : v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const STATUS_BADGE: Record<string, string> = {
  'Cadastrado': 'bg-surface text-muted border-border',
  'Em Andamento': 'bg-warning/10 text-warning border-warning/30',
  'Concluido': 'bg-success/10 text-success border-success/30',
  'Arquivado': 'bg-error/10 text-error border-error/30',
};

const StatusBadge: React.FC<{ value?: string | null }> = ({ value }) => {
  if (!value) return null;
  const cls = STATUS_BADGE[value] ?? 'bg-surface/10 text-muted border-border';
  return (
    <span data-testid="status-badge"
          className={`inline-flex items-center px-2 py-0.5 rounded-full border text-xs font-semibold ${cls}`}>
      {value}
    </span>
  );
};

export const ProcessoDetalhe: React.FC<ProcessoDetalheProps> = ({
  id,
  numeroProcesso,
  idArea,
  idRito,
  status = 'Cadastrado',
  valorCausa,
  idCliente,
  idReclamado,
  dataAutua,
  observacao,
}) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const isEditPriv = ['advogado', 'admin'].includes(user?.role ?? '');
  const [dados, setDados] = useState({
    numeroProcesso: numeroProcesso,
    idArea,
    idRito,
    status,
    valorCausa,
    dataAutua,
    observacao,
  });
  useEffect(() => {
    setDados({ numeroProcesso, idArea, idRito, status, valorCausa, dataAutua, observacao });
  }, [numeroProcesso, idArea, idRito, status, valorCausa, dataAutua, observacao]);

  const [movimentos, setMovements] = useState<Movimento[] | null>(null);
  const [registrarAberto, setRegistrarAberto] = useState(false);
  const [tipoMovimento, setTipoMovimento] = useState('');
  const [descricaoMovimento, setDescricaoMovimento] = useState('');
  const [editarAberto, setEditarAberto] = useState(false);
  const [editNumero, setEditNumero] = useState('');
  const [editArea, setEditArea] = useState<AreaProcesso | ''>('');
  const [editRito, setEditRito] = useState<RitoProcesso | ''>('');
  const [editDataAutua, setEditDataAutua] = useState('');
  const [editObservacao, setEditObservacao] = useState('');
  const [editValorCausa, setEditValorCausa] = useState('');
  const [erroAcao, setErroAcao] = useState<string | null>(null);

  // Fetch movimentos
  useEffect(() => {
    if (!id) { setMovements([]); return; }
    apiFetch<MovimentosResponse>(`/movimentos?processo_id=${encodeURIComponent(id)}`)
      .then((body) => setMovements(Array.isArray(body?.movimentos) ? (body.movimentos as unknown as Movimento[]) : []))
      .catch(() => setMovements([]));
  }, [id]);

  const movimentosOrdenados = useMemo(
    () => (movimentos ?? []).slice().sort((a, b) => a.data_movimento.localeCompare(b.data_movimento)),
    [movimentos]
  );

  const podeRegistrar = ['advogado', 'assistente', 'admin'].includes(user?.role ?? '');
  const podeArquivar = ['advogado', 'admin'].includes(user?.role ?? '');
  const podeExcluir = ['advogado', 'admin'].includes(user?.role ?? '');
  const podeGerenciarUsuarios = user?.role === 'admin';
  const podeVerValorCausa = isEditPriv;

  const buildPutBody = (novoStatus?: string) => ({
    id_cliente: idCliente,
    id_reclamado: idReclamado,
    numero_processo: editNumero || dados.numeroProcesso,
    data_autua: (editDataAutua || dados.dataAutua) || undefined,
    id_area: editArea || dados.idArea,
    id_rito: editRito || dados.idRito,
    observacao: isEditPriv ? ((editObservacao || dados.observacao) ?? undefined) : undefined,
    status: novoStatus ?? dados.status,
    ...(isEditPriv ? { valor_causa: Number(editValorCausa || dados.valorCausa) } : {}),
  });

  const openEdit = () => {
    setEditNumero(dados.numeroProcesso ?? '');
    setEditArea((dados.idArea as AreaProcesso) ?? '');
    setEditRito((dados.idRito as RitoProcesso) ?? '');
    setEditDataAutua(dados.dataAutua ?? '');
    setEditObservacao(dados.observacao ?? '');
    setEditValorCausa(dados.valorCausa !== undefined && dados.valorCausa !== null ? String(dados.valorCausa) : '');
    setErroAcao(null);
    setEditarAberto(true);
  };

  const handleSalvar = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!id) return;
    setErroAcao(null);
    try {
      await apiFetch(`/processos/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildPutBody()),
      });
      setDados((d) => ({
        ...d,
        numeroProcesso: editNumero,
        idArea: editArea as AreaProcesso,
        idRito: editRito as RitoProcesso,
        dataAutua: editDataAutua || undefined,
        observacao: isEditPriv ? (editObservacao || undefined) : d.observacao,
        valorCausa: isEditPriv && editValorCausa !== '' ? Number(editValorCausa) : d.valorCausa,
      }));
      setEditarAberto(false);
    } catch (err) {
      const detail = (err as { body?: { detail?: string } })?.body?.detail
        ?? (err as Error)?.message
        ?? 'Erro ao salvar processo.';
      setErroAcao(typeof detail === 'string' ? detail : 'Erro ao salvar processo.');
    }
  };

  const handleArquivar = async () => {
    if (!id) return;
    setErroAcao(null);
    try {
      await apiFetch(`/processos/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildPutBody('Arquivado')),
      });
      setDados((d) => ({ ...d, status: 'Arquivado' }));
    } catch (err) {
      const detail = (err as { body?: { detail?: string } })?.body?.detail
        ?? (err as Error)?.message
        ?? 'Erro ao arquivar processo.';
      setErroAcao(typeof detail === 'string' ? detail : 'Erro ao arquivar processo.');
    }
  };

  const handleRegistrar = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!id) return;
    try {
      const body = await apiFetch<{ movimento: Movimento } | Movimento>('/movimentos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          processo_id: id,
          tipo: tipoMovimento,
          descricao: descricaoMovimento || undefined,
        }),
      });
      const novo = 'movimento' in body ? body.movimento : body;
      setMovements((prev) => [...(prev ?? []), novo]);
      setRegistrarAberto(false);
      setTipoMovimento('');
      setDescricaoMovimento('');
    } catch { /* erro tratado silenciosamente; lista permanece */ }
  };

  const handleExcluir = async () => {
    if (!id) return;
    const ok = await confirm({
      title: 'Excluir processo?',
      description: 'O processo e seus movimentos deixarão de aparecer no escritório.',
      confirmLabel: 'Excluir',
      destructive: true,
    });
    if (!ok) return;
    try {
      await apiFetch(`/processos/${encodeURIComponent(id)}`, { method: 'DELETE' });
      navigate('/processos', { replace: true });
    } catch { /* não navega em erro */ }
  };

  return (
    <div className="p-6 space-y-6" aria-label="Detalhe do Processo">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-primary">Processo</h1>
          <p className="text-xs text-muted">detalhe do agregado</p>
        </div>
        <StatusBadge value={dados.status} />
      </header>

      {erroAcao && <div role="alert" className="border border-error/30 bg-error/10 text-error rounded px-4 py-2 text-sm">{erroAcao}</div>}

      <dl className="grid grid-cols-2 gap-3 text-sm md:grid-cols-3">
        <div><dt className="text-muted">IdProcesso</dt><dd aria-label="IdProcesso">{id ?? '—'}</dd></div>
        <div className="col-span-2 md:col-span-3"><dt className="text-muted">numero_processo</dt><dd aria-label="numero_processo">{dados.numeroProcesso ?? '—'}</dd></div>
        <div><dt className="text-muted">id_area</dt><dd aria-label="id_area">{dados.idArea ?? '—'}</dd></div>
        <div><dt className="text-muted">id_rito</dt><dd aria-label="id_rito">{dados.idRito ?? '—'}</dd></div>
        <div><dt className="text-muted">status</dt><dd aria-label="status">{dados.status}</dd></div>
        {podeVerValorCausa && (
          <div><dt className="text-muted">valor_causa</dt><dd aria-label="valor_causa">{money(dados.valorCausa)}</dd></div>
        )}
      </dl>

      <section aria-label="Ações" className="flex flex-wrap gap-2">
        {isEditPriv && (
          <button type="button" onClick={() => (editarAberto ? setEditarAberto(false) : openEdit())}
                  className="rounded border border-primary text-primary px-3 py-2">
            Editar
          </button>
        )}
        {podeRegistrar && (
          <button type="button" onClick={() => setRegistrarAberto((s) => !s)}
                  className="rounded bg-primary text-on-primary px-3 py-2">
            Registrar movimento
          </button>
        )}
        {podeArquivar && (
          <button type="button" onClick={handleArquivar} className="rounded border border-border px-3 py-2">
            Arquivar administrativamente
          </button>
        )}
        {podeExcluir && (
          <button type="button" onClick={handleExcluir}
                  className="rounded bg-error text-on-primary px-3 py-2">
            Excluir processo
          </button>
        )}
        {podeGerenciarUsuarios && (
          <a href="/admin/usuarios" aria-label="Gerenciar usuários"
             className="rounded border border-success text-success px-3 py-2">
            Gerenciar usuários
          </a>
        )}
      </section>

      {editarAberto && (
        <form
          aria-label="Editar processo"
          onSubmit={handleSalvar}
          className="border border-border rounded-2xl p-4 space-y-3 max-w-xl"
        >
          <h2 className="font-semibold">Editar processo</h2>
          <div>
            <label htmlFor="edit-numero" className="block text-sm font-semibold">numero_processo</label>
            <input id="edit-numero" aria-label="numero_processo" required value={editNumero}
                   onChange={(e) => setEditNumero(e.target.value)}
                   className="w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="edit-area" className="block text-sm font-semibold">id_area</label>
              <select id="edit-area" aria-label="id_area" value={editArea} onChange={(e) => setEditArea(e.target.value as AreaProcesso)}
                      className="w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary">
                <option value="Trabalhista">Trabalhista</option>
                <option value="Civel">Civel</option>
                <option value="Previdenciario">Previdenciario</option>
                <option value="Tributario">Tributario</option>
                <option value="Penal">Penal</option>
              </select>
            </div>
            <div>
              <label htmlFor="edit-rito" className="block text-sm font-semibold">id_rito</label>
              <select id="edit-rito" aria-label="id_rito" value={editRito} onChange={(e) => setEditRito(e.target.value as RitoProcesso)}
                      className="w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary">
                <option value="Ordinario">Ordinario</option>
                <option value="Sumario">Sumario</option>
                <option value="Especial">Especial</option>
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="edit-data" className="block text-sm font-semibold">data_autua</label>
            <input id="edit-data" aria-label="data_autua" type="date" value={editDataAutua}
                   onChange={(e) => setEditDataAutua(e.target.value)}
                   className="w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary" />
          </div>
          {podeVerValorCausa && (
            <div>
              <label htmlFor="edit-valor" className="block text-sm font-semibold">valor_causa</label>
              <input id="edit-valor" aria-label="valor_causa" type="number" min="0" step="0.01" value={editValorCausa}
                     onChange={(e) => setEditValorCausa(e.target.value)}
                     className="w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary" />
            </div>
          )}
          <div>
            <label htmlFor="edit-obs" className="block text-sm font-semibold">observacao</label>
            <textarea id="edit-obs" aria-label="observacao" value={editObservacao}
                      onChange={(e) => setEditObservacao(e.target.value)}
                      className="w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary" />
          </div>
          <div className="flex gap-2">
            <button type="submit" className="rounded bg-primary text-on-primary px-3 py-2">Salvar</button>
            <button type="button" onClick={() => setEditarAberto(false)} className="rounded border px-3 py-2">Cancelar</button>
          </div>
        </form>
      )}

      {registrarAberto && (
        <form
          aria-label="Registrar movimento"
          onSubmit={handleRegistrar}
          className="border border-border rounded-2xl p-4 space-y-3 max-w-xl"
        >
          <h2 className="font-semibold">Registrar movimento</h2>
          <div>
            <label htmlFor="tipo-mov" className="block text-sm font-semibold">Tipo</label>
            <input id="tipo-mov" aria-label="Tipo" required value={tipoMovimento}
                   onChange={(e) => setTipoMovimento(e.target.value)}
                   className="w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary" />
          </div>
          <div>
            <label htmlFor="descricao-mov" className="block text-sm font-semibold">Descrição</label>
            <textarea id="descricao-mov" aria-label="Descrição"
                      value={descricaoMovimento}
                      onChange={(e) => setDescricaoMovimento(e.target.value)}
                      className="w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary" />
          </div>
          <button type="submit" className="rounded bg-primary text-on-primary px-3 py-2">Salvar movimento</button>
        </form>
      )}

      <section>
        <h2 className="text-lg font-semibold mb-2">Linha do tempo</h2>
        <ol aria-label="Linha do tempo de movimentos" role="list"
            className="space-y-3 border-l-2 border-border pl-4">
          {movimentosOrdenados.map((m) => (
            <li key={m.movimento_id} data-testid="mov-item"
                className="relative pl-2">
              <span aria-hidden className="absolute -left-[1.1rem] top-1 h-3 w-3 rounded-full bg-muted" />
              <div className="text-xs text-muted">{m.data_movimento}</div>
              <div className="font-semibold">{m.tipo}</div>
              {m.descricao && <p className="text-sm text-secondary">{m.descricao}</p>}
              {m.status_novo && <div><StatusBadge value={m.status_novo} /></div>}
            </li>
          ))}
          {movimentosOrdenados.length === 0 && (
            <li className="text-sm text-muted">Sem movimentos registrados ainda.</li>
          )}
        </ol>
      </section>
    </div>
  );
};
