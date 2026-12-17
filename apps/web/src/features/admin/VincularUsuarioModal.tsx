/**
 * VincularUsuarioModal — cria o Vínculo de um Usuário com o escritório atual, a
 * partir da linha dele em /admin/usuarios (spec docs/specs/unificar-paginas.md).
 */
import React, { useState } from 'react';
import { FormProvider, useForm } from 'react-hook-form';
import { useMutation } from '@tanstack/react-query';
import type { UserOut } from './useUsers';
import { apiErrorMessage, apiFetch } from '../../lib/api';
import type { Vinculo } from '../../contexts/OfficeContext';
import { SelectField } from '../../fields';
import { Button } from '../../ui/Button';
import { Modal } from '../../ui/Modal';
import { useToast } from '../../ui/Toast';
import { OfficeName, type ActiveOffice } from './activeOffice';

interface FormValues { role: Vinculo['role'] }

const ROLE_OPTIONS: { value: Vinculo['role']; label: string }[] = [
  { value: 'advogado', label: 'advogado' },
  { value: 'assistente', label: 'assistente' },
];
const FORM_ID = 'vincular-usuario-form';

export interface VincularUsuarioModalProps {
  user: UserOut;
  office: ActiveOffice;
  /** Chamado com o Vínculo criado; quem abre o diálogo o fecha e atualiza a tabela. */
  onSuccess: (vinculo: Vinculo) => void;
  onCancel: () => void;
}

export const VincularUsuarioModal: React.FC<VincularUsuarioModalProps> = ({ user, office, onSuccess, onCancel }) => {
  const toast = useToast();
  const [apiError, setApiError] = useState<string | null>(null);
  // O papel `admin` é global e não existe no Vínculo.
  const form = useForm<FormValues>({ defaultValues: { role: user.role === 'admin' ? 'advogado' : user.role } });

  const vincular = useMutation({
    mutationFn: ({ role }: FormValues) =>
      apiFetch<{ vinculo: Vinculo }>('/vinculos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: user.user_id, escritorio_id: office.id, role }),
      }),
    onSuccess: ({ vinculo }) => { toast.success('Vínculo criado.'); onSuccess(vinculo); },
    onError: (e) => setApiError(apiErrorMessage(e, 'Erro ao vincular usuário.')),
  });
  const busy = vincular.isPending;

  const onSubmit = (values: FormValues) => {
    if (busy) return;
    setApiError(null);
    vincular.mutate(values);
  };

  return (
    <Modal
      open
      onClose={onCancel}
      closeDisabled={busy}
      title="Vincular usuário"
      footer={
        <>
          <Button type="button" variant="secondary" disabled={busy} onClick={onCancel}>Cancelar</Button>
          <Button type="submit" form={FORM_ID} variant="primary" disabled={busy} aria-busy={busy}>
            {busy ? 'Vinculando…' : 'Vincular'}
          </Button>
        </>
      }
    >
      <FormProvider {...form}>
        <form id={FORM_ID} aria-label="Vincular usuário" noValidate onSubmit={form.handleSubmit(onSubmit)} className="space-y-3">
          <p className="text-sm">
            {user.nome} ({user.login}) será vinculado ao escritório <OfficeName office={office} />.
          </p>
          <SelectField name="role" id="vincular-usuario-role" label="Papel" options={ROLE_OPTIONS} />
          {apiError && <p role="alert" className="text-error text-sm">{apiError}</p>}
        </form>
      </FormProvider>
    </Modal>
  );
};
