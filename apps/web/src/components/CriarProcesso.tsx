/**
 * CriarProcesso — página /processos/novo (F5).
 * valor_causa apenas para advogado/admin (assistente não vê/envia).
 * GET /reclamados ausente no backend → id_reclamado texto/UUID livre.
 */
import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../hooks/useAuth';
import { apiFetch, ApiError } from '../lib/api';
import { Area, Rito } from '../types/api';

const CNJ_REGEX = /^\d{7}-\d{2}\.\d{4}\.\d{1}\.\d{2}\.\d{4}$/;

interface ProcessoCriado { processo_id?: string; id?: string }
interface CriarResponse { status: string; processo: ProcessoCriado }

export const CriarProcesso: React.FC = () => {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { user } = useAuth();
  const role = user?.role;
  const canValorCausa = role === 'advogado' || role === 'admin';

  const [numeroProcesso, setNumeroProcesso] = useState('');
  const [dataAutua, setDataAutua] = useState('');
  const [valorCausa, setValorCausa] = useState('');
  const [idArea, setIdArea] = useState('');
  const [idRito, setIdRito] = useState('');
  const [idCliente, setIdCliente] = useState('');
  const [idReclamado, setIdReclamado] = useState('');
  const [observacao, setObservacao] = useState('');
  const [erro, setErro] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      apiFetch<CriarResponse>('/processos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
    onSuccess: (resp) => {
      void qc.invalidateQueries({ queryKey: ['processos'] });
      const id = resp?.processo?.processo_id ?? resp?.processo?.id;
      navigate(`/processos/${id}`);
    },
    onError: (e) => {
      setErro(e instanceof ApiError ? `Erro na API (${e.status}).` : 'Erro ao criar processo.');
    },
  });

  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErro(null);
    if (numeroProcesso && !CNJ_REGEX.test(numeroProcesso)) {
      setErro('Número do processo deve seguir o padrão CNJ (NNNNNNN-DD.AAAA.J.TR.OOOO) ou ficar vazio.');
      return;
    }
    const body: Record<string, unknown> = {
      status: 'criado',
      id_cliente: idCliente,
      id_reclamado: idReclamado,
      numero_processo: numeroProcesso || null,
      id_area: idArea,
      id_rito: idRito,
    };
    if (dataAutua) body.data_autua = dataAutua;
    if (canValorCausa && valorCausa) body.valor_causa = valorCausa;
    if (observacao) body.observacao = observacao;
    mutation.mutate(body);
  };

  const inputCls = 'w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary';

  return (
    <form aria-label="Criar Processo" onSubmit={onSubmit} className="p-6 space-y-4 max-w-2xl">
      <h1 className="text-2xl font-bold">Novo Processo</h1>

      <label htmlFor="numero_processo">Número do Processo (CNJ)</label>
      <input id="numero_processo" aria-label="Número do Processo" className={inputCls}
             maxLength={25} placeholder="1234567-89.2026.1.23.4567"
             value={numeroProcesso} onChange={(e) => setNumeroProcesso(e.target.value)} />

      <label htmlFor="data_autua">Data de Autuação</label>
      <input id="data_autua" type="date" aria-label="Data de Autuação" className={inputCls}
             value={dataAutua} onChange={(e) => setDataAutua(e.target.value)} />

      {canValorCausa && (
        <>
          <label htmlFor="valor_causa">Valor da Causa</label>
          <input id="valor_causa" type="number" step="0.01" min="0" aria-label="Valor da Causa" className={inputCls}
                 value={valorCausa} onChange={(e) => setValorCausa(e.target.value)} />
        </>
      )}

      <label htmlFor="id_area">Área <span className="text-error">*</span></label>
      <select id="id_area" aria-label="Área" className={inputCls} value={idArea}
              onChange={(e) => setIdArea(e.target.value)} required>
        <option value="">Selecione…</option>
        {Object.values(Area).map((a) => <option key={a} value={a}>{a}</option>)}
      </select>

      <label htmlFor="id_rito">Rito <span className="text-error">*</span></label>
      <select id="id_rito" aria-label="Rito" className={inputCls} value={idRito}
              onChange={(e) => setIdRito(e.target.value)} required>
        <option value="">Selecione…</option>
        {Object.values(Rito).map((r) => <option key={r} value={r}>{r}</option>)}
      </select>

      <label htmlFor="id_cliente">ID do Cliente <span className="text-error">*</span></label>
      <input id="id_cliente" aria-label="id_cliente" className={inputCls} placeholder="UUID"
             value={idCliente} onChange={(e) => setIdCliente(e.target.value)} required />
      <Link to="/clientes/novo" className="text-sm underline">Cadastrar novo cliente</Link>

      <label htmlFor="id_reclamado">ID do Reclamado <span className="text-error">*</span></label>
      <input id="id_reclamado" aria-label="id_reclamado" className={inputCls} placeholder="UUID"
             value={idReclamado} onChange={(e) => setIdReclamado(e.target.value)} required />
      <Link to="/reclamados/novo" className="text-sm underline">Cadastrar novo reclamado</Link>

      <label htmlFor="observacao">Observação</label>
      <textarea id="observacao" aria-label="Observação" className={inputCls}
                value={observacao} onChange={(e) => setObservacao(e.target.value)} />

      {erro && <p role="alert">{erro}</p>}

      <button type="submit" className="px-4 py-2 bg-slate-900 text-white rounded" disabled={mutation.isPending}>
        {mutation.isPending ? 'Criando…' : 'Criar Processo'}
      </button>
    </form>
  );
};
