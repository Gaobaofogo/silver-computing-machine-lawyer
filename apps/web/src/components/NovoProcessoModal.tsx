/**
 * NovoProcessoModal — cadastro de Processo em modal sobre /processos
 * (spec docs/specs/processo-cadastro-modal.md).
 */
import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../hooks/useAuth';
import { ApiError, apiFetch } from '../lib/api';
import { maskCnpjLgpd, maskCpfLgpd } from '../lib/masks';
import { Area, Rito } from '../types/api';
import { Button } from './ui/Button';
import { Combobox, type ComboboxOption } from './ui/Combobox';
import { Modal } from './ui/Modal';

interface ClienteOpcao { cliente_id: string; nome_completo: string; cpf?: string | null }
interface ReclamadoOpcao {
  reclamado_id: string; tipo: 'pf' | 'pj'; nome?: string | null; razao?: string | null;
  cpf?: string | null; cnpj?: string | null;
}

interface NovoProcessoForm {
  id_cliente: string;
  id_reclamado: string;
  id_area: string;
  id_rito: string;
  numero_processo: string;
  data_autua: string;
  valor_causa: string;
  observacao: string;
}

interface CriarProcessoResponse { status: string; processo: Record<string, unknown> }

const CNJ_REGEX = /^\d{7}-\d{2}\.\d{4}\.\d{1}\.\d{2}\.\d{4}$/;
const VALOR_REGEX = /^\d{1,8}(\.\d{1,2})?$/;
const OBS_MAX = 2000;

const AREA_LABELS: Record<Area, string> = {
  [Area.Trabalhista]: 'Trabalhista',
  [Area.Civel]: 'Cível',
  [Area.Previdenciario]: 'Previdenciário',
  [Area.Tributario]: 'Tributário',
  [Area.Penal]: 'Penal',
};
const RITO_LABELS: Record<Rito, string> = {
  [Rito.Ordinario]: 'Ordinário',
  [Rito.Sumario]: 'Sumário',
  [Rito.Especial]: 'Especial',
};

const VAZIO: NovoProcessoForm = {
  id_cliente: '', id_reclamado: '', id_area: '', id_rito: '',
  numero_processo: '', data_autua: '', valor_causa: '', observacao: '',
};

const clienteLabel = (c: ClienteOpcao) => `${c.nome_completo} — ${maskCpfLgpd(c.cpf)}`;
const reclamadoLabel = (r: ReclamadoOpcao) =>
  r.tipo === 'pj' || (!r.nome && r.razao)
    ? `${r.razao ?? ''} — ${maskCnpjLgpd(r.cnpj)}`
    : `${r.nome ?? ''} — ${maskCpfLgpd(r.cpf)}`;

/** Mensagem de erro da API em português: `detail` string ou lista de erros de validação. */
const erroDaApi = (err: unknown): string => {
  if (err instanceof ApiError) {
    const detail = (err.body as { detail?: unknown } | null)?.detail;
    if (typeof detail === 'string' && detail) return detail;
    if (Array.isArray(detail)) {
      const msgs = detail
        .map((d) => (d as { msg?: unknown } | null)?.msg)
        .filter((m): m is string => typeof m === 'string');
      if (msgs.length) return msgs.join('; ');
    }
  }
  return 'Erro ao cadastrar processo.';
};

const inputCls = 'w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary';
const labelCls = 'text-xs font-semibold text-secondary';

const FieldError: React.FC<{ id: string; message?: string }> = ({ id, message }) =>
  message ? <p id={id} role="alert" className="text-error text-xs mt-1">{message}</p> : null;

export interface NovoProcessoModalProps {
  onClose: () => void;
  /** Chamado depois que o Processo foi salvo e a lista invalidada. */
  onCreated: () => void;
}

export const NovoProcessoModal: React.FC<NovoProcessoModalProps> = ({ onClose, onCreated }) => {
  const { user } = useAuth();
  const canValorCausa = user?.role === 'advogado' || user?.role === 'admin';
  const qc = useQueryClient();
  const [erro, setErro] = useState<string | null>(null);

  const clientes = useQuery({
    queryKey: ['clientes', 'opcoes-ativos'],
    queryFn: () => apiFetch<{ clientes: ClienteOpcao[] }>('/clientes?status=Ativo'),
  });
  const reclamados = useQuery({
    queryKey: ['reclamados', 'opcoes'],
    queryFn: () => apiFetch<{ reclamados: ReclamadoOpcao[] }>('/reclamados'),
  });
  const clienteOptions: ComboboxOption[] = (clientes.data?.clientes ?? [])
    .map((c) => ({ value: c.cliente_id, label: clienteLabel(c) }));
  const reclamadoOptions: ComboboxOption[] = (reclamados.data?.reclamados ?? [])
    .map((r) => ({ value: r.reclamado_id, label: reclamadoLabel(r) }));

  const { control, register, handleSubmit, formState: { errors } } = useForm<NovoProcessoForm>({
    defaultValues: VAZIO,
  });
  const observacao = useWatch({ control, name: 'observacao' });

  const mutation = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      apiFetch<CriarProcessoResponse>('/processos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['processos'] });
      onCreated();
    },
    onError: (e) => setErro(erroDaApi(e)),
  });
  const busy = mutation.isPending;

  const onSubmit = (v: NovoProcessoForm) => {
    if (busy) return;
    setErro(null);
    const body: Record<string, unknown> = {
      id_cliente: v.id_cliente,
      id_reclamado: v.id_reclamado,
      id_area: v.id_area,
      id_rito: v.id_rito,
    };
    if (v.numero_processo.trim()) body.numero_processo = v.numero_processo.trim();
    if (v.data_autua) body.data_autua = v.data_autua;
    if (canValorCausa && v.valor_causa.trim()) body.valor_causa = v.valor_causa.trim();
    if (v.observacao.trim()) body.observacao = v.observacao.trim();
    mutation.mutate(body);
  };

  const a11y = (name: keyof NovoProcessoForm) => ({
    'aria-invalid': errors[name] ? true : undefined,
    'aria-describedby': errors[name] ? `novo-processo-${name}-erro` : undefined,
  });

  return (
    <Modal open onClose={onClose} closeDisabled={busy} title="Novo Processo">
      <form aria-label="Novo Processo" noValidate onSubmit={handleSubmit(onSubmit)} className="space-y-3">
        <div>
          <Controller
            control={control}
            name="id_cliente"
            rules={{ required: 'Selecione o cliente.' }}
            render={({ field, fieldState }) => (
              <Combobox label="Cliente" required options={clienteOptions} value={field.value}
                        onChange={field.onChange} onBlur={field.onBlur} error={fieldState.error?.message}
                        loading={clientes.isLoading}
                        loadError={clientes.error ? 'Erro ao carregar clientes.' : null}
                        placeholder="Digite o nome do cliente" />
            )}
          />
          <Link to="/clientes/novo" className="text-xs underline">Cadastrar novo cliente</Link>
        </div>
        <div>
          <Controller
            control={control}
            name="id_reclamado"
            rules={{ required: 'Selecione o reclamado.' }}
            render={({ field, fieldState }) => (
              <Combobox label="Reclamado" required options={reclamadoOptions} value={field.value}
                        onChange={field.onChange} onBlur={field.onBlur} error={fieldState.error?.message}
                        loading={reclamados.isLoading}
                        loadError={reclamados.error ? 'Erro ao carregar reclamados.' : null}
                        placeholder="Digite o nome ou a razão social" />
            )}
          />
          <Link to="/reclamados/novo" className="text-xs underline">Cadastrar novo reclamado</Link>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="novo-processo-area" className={labelCls}>Área<span className="text-error"> *</span></label>
            <select id="novo-processo-area" className={inputCls} aria-required {...a11y('id_area')}
                    {...register('id_area', { required: 'Selecione a área.' })}>
              <option value="">Selecione…</option>
              {Object.values(Area).map((a) => <option key={a} value={a}>{AREA_LABELS[a]}</option>)}
            </select>
            <FieldError id="novo-processo-id_area-erro" message={errors.id_area?.message} />
          </div>
          <div>
            <label htmlFor="novo-processo-rito" className={labelCls}>Rito<span className="text-error"> *</span></label>
            <select id="novo-processo-rito" className={inputCls} aria-required {...a11y('id_rito')}
                    {...register('id_rito', { required: 'Selecione o rito.' })}>
              <option value="">Selecione…</option>
              {Object.values(Rito).map((r) => <option key={r} value={r}>{RITO_LABELS[r]}</option>)}
            </select>
            <FieldError id="novo-processo-id_rito-erro" message={errors.id_rito?.message} />
          </div>
          <div>
            <label htmlFor="novo-processo-numero" className={labelCls}>Número do processo (CNJ)</label>
            <input id="novo-processo-numero" className={inputCls} maxLength={25}
                   placeholder="1234567-89.2026.1.23.4567" {...a11y('numero_processo')}
                   {...register('numero_processo', {
                     validate: (v) => !v.trim() || CNJ_REGEX.test(v.trim())
                       || 'Número do processo deve seguir o padrão CNJ (NNNNNNN-DD.AAAA.J.TR.OOOO) ou ficar vazio.',
                   })} />
            <FieldError id="novo-processo-numero_processo-erro" message={errors.numero_processo?.message} />
          </div>
          <div>
            <label htmlFor="novo-processo-data" className={labelCls}>Data de autuação</label>
            <input id="novo-processo-data" type="date" className={inputCls} {...register('data_autua')} />
          </div>
          {canValorCausa && (
            <div>
              <label htmlFor="novo-processo-valor" className={labelCls}>Valor da causa (R$)</label>
              <input id="novo-processo-valor" type="number" inputMode="decimal" step="0.01" min="0"
                     className={inputCls} {...a11y('valor_causa')}
                     {...register('valor_causa', {
                       validate: (v) => !v.trim() || VALOR_REGEX.test(v.trim())
                         || 'Valor da causa deve ser um valor em reais com até duas casas decimais.',
                     })} />
              <FieldError id="novo-processo-valor_causa-erro" message={errors.valor_causa?.message} />
            </div>
          )}
        </div>

        <div>
          <label htmlFor="novo-processo-observacao" className={labelCls}>Observação</label>
          <textarea id="novo-processo-observacao" className={inputCls} rows={3} maxLength={OBS_MAX}
                    {...a11y('observacao')}
                    aria-describedby={`novo-processo-observacao-contador${errors.observacao ? ' novo-processo-observacao-erro' : ''}`}
                    {...register('observacao', {
                      validate: (v) => {
                        const t = v.trim();
                        if (!t) return true;
                        if (t.length < 2) return 'Observação deve ter ao menos 2 caracteres.';
                        if (t.length > OBS_MAX) return `Observação deve ter no máximo ${OBS_MAX} caracteres.`;
                        return true;
                      },
                    })} />
          <p id="novo-processo-observacao-contador" className="text-xs text-muted text-right">
            {(observacao ?? '').length}/{OBS_MAX}
          </p>
          <FieldError id="novo-processo-observacao-erro" message={errors.observacao?.message} />
        </div>

        {erro && <p role="alert" className="text-error text-sm">{erro}</p>}

        <div className="flex justify-end">
          <Button type="submit" variant="primary" disabled={busy} aria-busy={busy}>
            {busy ? 'Salvando…' : 'Salvar'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
