/**
 * OabsModal — edita as OABs de um Usuário a partir da linha dele em /admin/usuarios:
 * a principal, impressa na Procuração e no Contrato, e as suplementares, usadas só na
 * busca de publicações (spec docs/specs/publicacoes-djen.md).
 */
import React, { useRef, useState } from 'react';
import { FormProvider, useFieldArray, useForm } from 'react-hook-form';
import { useMutation } from '@tanstack/react-query';
import type { Oab, UserOut } from './useUsers';
import { apiErrorMessage, apiFetch } from '../../lib/api';
import { validarOabNumero } from '../../lib/validators';
import { UF_OPTIONS } from '../../types/api';
import { Field, SelectField } from '../../fields';
import { Button } from '../../ui/Button';
import { Modal } from '../../ui/Modal';
import { useToast } from '../../ui/Toast';

interface FormValues { principal: Oab; suplementares: Oab[] }

/** Corpo do PUT /users/{id}/oabs. */
interface OabsBody { oab_numero: string | null; oab_uf: string | null; oabs_suplementares: Oab[] }

const VAZIA: Oab = { numero: '', uf: '' };
const FORM_ID = 'oabs-form';

const toBody = ({ principal, suplementares }: FormValues): OabsBody => ({
  oab_numero: principal.numero.trim() || null,
  oab_uf: principal.uf || null,
  oabs_suplementares: suplementares.map(({ numero, uf }) => ({ numero: numero.trim(), uf })),
});

export interface OabsModalProps {
  user: UserOut;
  /** Chamado depois de salvar; quem abre o diálogo o fecha e recarrega a lista. */
  onSuccess: () => void;
  onCancel: () => void;
}

export const OabsModal: React.FC<OabsModalProps> = ({ user, onSuccess, onCancel }) => {
  const toast = useToast();
  const [apiError, setApiError] = useState<string | null>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const form = useForm<FormValues>({
    defaultValues: {
      principal: { numero: user.oab_numero ?? '', uf: user.oab_uf ?? '' },
      suplementares: user.oabs_suplementares ?? [],
    },
  });
  const { control, getValues, handleSubmit, setValue } = form;
  const { fields, append, remove } = useFieldArray({ control, name: 'suplementares' });

  const salvar = useMutation({
    mutationFn: (values: FormValues) => apiFetch<UserOut>(`/users/${encodeURIComponent(user.user_id)}/oabs`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(toBody(values)),
    }),
    onSuccess: () => { toast.success('OABs atualizadas.'); onSuccess(); },
    onError: (e) => setApiError(apiErrorMessage(e, 'Erro ao salvar as OABs.')),
  });
  const busy = salvar.isPending;

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    setApiError(null);
    return handleSubmit((values) => { if (!busy) salvar.mutate(values); })(e);
  };

  // O botão usado some com a linha: o foco vai para um que fica.
  const removeOab = (index: number) => { remove(index); addButton.current?.focus(); };
  const makeMain = (index: number) => {
    const { principal, suplementares } = getValues();
    setValue('principal', { ...suplementares[index] });
    if (principal.numero.trim() || principal.uf) setValue(`suplementares.${index}`, { ...principal });
    else removeOab(index);
  };

  const title = `OABs de ${user.nome}`;
  return (
    <Modal
      open
      onClose={onCancel}
      closeDisabled={busy}
      title={title}
      footer={
        <>
          <Button type="button" variant="secondary" disabled={busy} onClick={onCancel}>Cancelar</Button>
          <Button type="submit" form={FORM_ID} variant="primary" disabled={busy} aria-busy={busy}>
            {busy ? 'Salvando…' : 'Salvar'}
          </Button>
        </>
      }
    >
      <FormProvider {...form}>
        <form id={FORM_ID} aria-label={title} noValidate onSubmit={submit} className="space-y-4">
          <p className="text-sm text-muted">
            A OAB principal é a impressa na Procuração e no Contrato. As publicações são buscadas por todas.
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {/* As duas em branco: sem OAB principal. */}
            <Field name="principal.numero" id="oab-principal-numero" label="Número da OAB principal" maxLength={20}
              rules={{ validate: {
                falta: (v) => v.trim() !== '' || !getValues('principal.uf') || 'Informe o número da OAB.',
                formato: validarOabNumero,
              } }} />
            <SelectField name="principal.uf" id="oab-principal-uf" label="UF da OAB principal" options={UF_OPTIONS} placeholder="Selecione"
              rules={{ validate: (v) => v !== '' || !getValues('principal.numero').trim() || 'Selecione a UF da OAB.' }} />
          </div>
          {fields.map((field, index) => {
            const nome = `OAB suplementar ${index + 1}`;
            return (
              <div key={field.id} role="group" aria-label={nome} className="space-y-2 border-t border-border pt-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Field name={`suplementares.${index}.numero`} id={`oab-suplementar-${index}-numero`} label={`Número da ${nome}`}
                    required maxLength={20} rules={{ validate: validarOabNumero }} />
                  <SelectField name={`suplementares.${index}.uf`} id={`oab-suplementar-${index}-uf`} label={`UF da ${nome}`}
                    required options={UF_OPTIONS} placeholder="Selecione" />
                </div>
                <div className="flex gap-2">
                  <Button type="button" variant="ghost" disabled={busy} aria-label={`Tornar principal a ${nome}`}
                    onClick={() => makeMain(index)}>Tornar principal</Button>
                  <Button type="button" variant="danger" disabled={busy} aria-label={`Remover a ${nome}`}
                    onClick={() => removeOab(index)}>Remover</Button>
                </div>
              </div>
            );
          })}
          <Button ref={addButton} type="button" variant="outline" disabled={busy} onClick={() => append(VAZIA)}>Adicionar OAB</Button>
          {apiError && <p role="alert" className="text-error text-sm">{apiError}</p>}
        </form>
      </FormProvider>
    </Modal>
  );
};
