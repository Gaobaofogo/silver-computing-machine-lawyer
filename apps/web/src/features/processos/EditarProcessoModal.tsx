/**
 * EditarProcessoModal — edição do Processo no detalhe (ADR-0011 emenda).
 * `valor_causa` só aparece para quem pode alterá-lo (ADR-0007); os demais
 * reenviam o valor atual, porque o PUT substitui o Processo inteiro.
 */
import React from 'react';
import { FormProvider, useForm } from 'react-hook-form';
import { formatMoeda, parseMoeda } from '../../lib/masks';
import { Area, AREA_LABELS, Rito, RITO_LABELS } from '../../types/api';
import { Field, SelectField, TextareaField, minLength, type Mask } from '../../fields';
import { Button } from '../../ui/Button';
import { Modal } from '../../ui/Modal';
import { putBody, type ProcessoDetalheData, type ProcessoPutBody } from './processoDetalheData';

const CNJ_REGEX = /^\d{7}-\d{2}\.\d{4}\.\d{1}\.\d{2}\.\d{4}$/;
const OBS_MAX = 2000;
const AREA_OPTIONS = Object.values(Area).map((a) => ({ value: a, label: AREA_LABELS[a] }));
const RITO_OPTIONS = Object.values(Rito).map((r) => ({ value: r, label: RITO_LABELS[r] }));
const moeda: Mask = { format: formatMoeda, validate: () => true, placeholder: 'R$ 0,00', inputMode: 'numeric' };

const validarCnj = (v: string) => !v.trim() || CNJ_REGEX.test(v.trim())
  || 'Número do processo deve seguir o padrão CNJ (NNNNNNN-DD.AAAA.J.TR.OOOO) ou ficar vazio.';

interface EditarForm {
  numero_processo: string;
  id_area: string;
  id_rito: string;
  data_autua: string;
  valor_causa: string;
  observacao: string;
}

const EDIT_FORM_ID = 'editar-processo-form';

export const EditarProcessoModal: React.FC<{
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
