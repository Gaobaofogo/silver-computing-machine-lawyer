/**
 * NovoProcessoModal — cadastro de Processo em modal sobre /processos
 * (spec docs/specs/processo-cadastro-modal.md).
 */
import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Controller, FormProvider, useForm, useWatch } from 'react-hook-form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useOfficeLink } from '../../contexts/OfficeContext';
import { useAuth } from '../auth/useAuth';
import { apiErrorMessage, apiFetch } from '../../lib/api';
import { NOVO_PARAM } from '../../lib/addressParams';
import { clienteLabel, reclamadoLabel } from '../../lib/format';
import { formatMoeda, parseMoeda } from '../../lib/masks';
import { Area, type CriarProcessoPayload, Rito } from '../../types/api';
import { AREA_OPTIONS, RITO_OPTIONS } from './processoOptions';
import { Field, SelectField, TextareaField, masks, type Mask } from '../../fields';
import { Button } from '../../ui/Button';
import { Combobox, type ComboboxOption } from '../../ui/Combobox';
import { Modal } from '../../ui/Modal';
import { useToast } from '../../ui/Toast';

interface ClienteOption { cliente_id: string; nome_completo: string; cpf?: string | null }
interface ReclamadoOption {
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

const OBS_MAX = 2000;

const VAZIO: NovoProcessoForm = {
  id_cliente: '', id_reclamado: '', id_area: '', id_rito: '',
  numero_processo: '', data_autua: '', valor_causa: '', observacao: '',
};

/** Valor monetário: formata ao digitar; o envio converte com parseMoeda. */
const moeda: Mask = { format: formatMoeda, validate: () => true, placeholder: 'R$ 0,00', inputMode: 'numeric' };

const validarObservacao = (v: string) => {
  const t = v.trim();
  if (!t) return true;
  if (t.length < 2) return 'Observação deve ter ao menos 2 caracteres.';
  if (t.length > OBS_MAX) return `Observação deve ter no máximo ${OBS_MAX} caracteres.`;
  return true;
};

const FORM_ID = 'novo-processo-form';

export interface NovoProcessoModalProps {
  /** Chamado depois que o Processo foi salvo; não é chamado se o usuário já saiu da tela. */
  onSuccess: () => void;
  /** Chamado quando o usuário fecha o modal sem salvar. */
  onCancel: () => void;
}

export const NovoProcessoModal: React.FC<NovoProcessoModalProps> = ({ onSuccess, onCancel }) => {
  const { user } = useAuth();
  const canValorCausa = user?.role === 'advogado' || user?.role === 'admin';
  const qc = useQueryClient();
  const toast = useToast();
  const officeLink = useOfficeLink();
  const [apiError, setApiError] = useState<string | null>(null);

  const clientes = useQuery({
    queryKey: ['clientes', 'opcoes-ativos'],
    queryFn: () => apiFetch<{ clientes: ClienteOption[] }>('/clientes?status=Ativo'),
  });
  const reclamados = useQuery({
    queryKey: ['reclamados', 'opcoes'],
    queryFn: () => apiFetch<{ reclamados: ReclamadoOption[] }>('/reclamados'),
  });
  const clienteOptions: ComboboxOption[] = (clientes.data?.clientes ?? [])
    .map((c) => ({ value: c.cliente_id, label: clienteLabel(c) }));
  const reclamadoOptions: ComboboxOption[] = (reclamados.data?.reclamados ?? [])
    .map((r) => ({ value: r.reclamado_id, label: reclamadoLabel(r) }));

  const form = useForm<NovoProcessoForm>({ defaultValues: VAZIO });
  const { control, handleSubmit } = form;
  const observacao = useWatch({ control, name: 'observacao' });

  const mutation = useMutation({
    mutationFn: (body: CriarProcessoPayload) =>
      apiFetch<CriarProcessoResponse>('/processos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      // A lista (useEntityList) e os demais usos de Processos.
      void qc.invalidateQueries({ queryKey: ['entity-list', '/processos'] });
      void qc.invalidateQueries({ queryKey: ['processos'] });
      toast.success('Processo cadastrado com sucesso.');
    },
    onError: (err) => setApiError(apiErrorMessage(err, 'Erro ao cadastrar processo.')),
  });
  const busy = mutation.isPending;

  const onSubmit = (v: NovoProcessoForm) => {
    if (busy) return;
    setApiError(null);
    const body: CriarProcessoPayload = {
      id_cliente: v.id_cliente,
      id_reclamado: v.id_reclamado,
      id_area: v.id_area as Area,
      id_rito: v.id_rito as Rito,
    };
    const valorCausa = parseMoeda(v.valor_causa);
    if (v.numero_processo.trim()) body.numero_processo = v.numero_processo.trim();
    if (v.data_autua) body.data_autua = v.data_autua;
    if (canValorCausa && valorCausa) body.valor_causa = valorCausa;
    if (v.observacao.trim()) body.observacao = v.observacao.trim();
    // Fechar fica aqui, e não na mutation: se o usuário saiu da lista, não é chamado e não o traz de volta.
    mutation.mutate(body, { onSuccess });
  };

  return (
    <Modal
      open
      onClose={onCancel}
      closeDisabled={busy}
      title="Novo Processo"
      footer={
        <>
          <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>Cancelar</Button>
          <Button type="submit" form={FORM_ID} variant="primary" disabled={busy} aria-busy={busy}>
            {busy ? 'Salvando…' : 'Salvar'}
          </Button>
        </>
      }
    >
      <FormProvider {...form}>
      <form id={FORM_ID} aria-label="Novo Processo" noValidate onSubmit={handleSubmit(onSubmit)} className="space-y-3">
        <div>
          <Controller
            control={control}
            name="id_cliente"
            rules={{ required: 'Cliente: campo obrigatório.' }}
            render={({ field, fieldState }) => (
              <Combobox label="Cliente" required options={clienteOptions} value={field.value}
                        onChange={field.onChange} onBlur={field.onBlur} error={fieldState.error?.message}
                        loading={clientes.isLoading}
                        loadError={clientes.error ? 'Erro ao carregar clientes.' : null}
                        placeholder="Digite o nome do cliente" />
            )}
          />
          <Link to={officeLink(`/clientes?${NOVO_PARAM}=1`)} className="text-xs underline">Cadastrar novo cliente</Link>
        </div>
        <div>
          <Controller
            control={control}
            name="id_reclamado"
            rules={{ required: 'Reclamado: campo obrigatório.' }}
            render={({ field, fieldState }) => (
              <Combobox label="Reclamado" required options={reclamadoOptions} value={field.value}
                        onChange={field.onChange} onBlur={field.onBlur} error={fieldState.error?.message}
                        loading={reclamados.isLoading}
                        loadError={reclamados.error ? 'Erro ao carregar reclamados.' : null}
                        placeholder="Digite o nome ou a razão social" />
            )}
          />
          <Link to={officeLink(`/reclamados?${NOVO_PARAM}=1`)} className="text-xs underline">Cadastrar novo reclamado</Link>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <SelectField name="id_area" id="novo-processo-area" label="Área" required
                       options={AREA_OPTIONS} placeholder="Selecione…" />
          <SelectField name="id_rito" id="novo-processo-rito" label="Rito" required
                       options={RITO_OPTIONS} placeholder="Selecione…" />
          <Field name="numero_processo" id="novo-processo-numero" label="Número do processo (CNJ)"
                 mask={masks.cnj} />
          <Field name="data_autua" id="novo-processo-data" label="Data de autuação" type="date" />
          {canValorCausa && (
            <Field name="valor_causa" id="novo-processo-valor" label="Valor da causa (R$)" mask={moeda} />
          )}
        </div>

        <TextareaField name="observacao" id="novo-processo-observacao" label="Observação" rows={3}
                       maxLength={OBS_MAX} rules={{ validate: validarObservacao }}
                       hint={<span className="block text-right">{(observacao ?? '').trim().length}/{OBS_MAX}</span>} />

        {apiError && <p role="alert" className="text-error text-sm">{apiError}</p>}
      </form>
      </FormProvider>
    </Modal>
  );
};
