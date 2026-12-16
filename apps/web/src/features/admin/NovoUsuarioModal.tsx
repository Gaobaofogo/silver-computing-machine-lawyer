/**
 * NovoUsuarioModal — cadastro de Usuário em modal sobre /admin/usuarios
 * (spec docs/specs/usuarios-cadastro-modal.md).
 */
import React, { useState } from 'react';
import { FormProvider, useForm, useWatch } from 'react-hook-form';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { UserOut } from './useUsers';
import { apiErrorMessage, apiFetch } from '../../lib/api';
import { UFS } from '../../types/api';
import { Field, SelectField } from '../../fields';
import { Button } from '../../ui/Button';
import { Modal } from '../../ui/Modal';
import { useToast } from '../../ui/Toast';
import { useCurrentOffice, type Office, type Vinculo } from '../../contexts/OfficeContext';
import { validarSenhaPolitica } from '../../lib/validators';
import { SenhaPolicyChecklist } from './SenhaPolicyChecklist';

type Role = UserOut['role'];
interface FormValues { login: string; nome: string; role: Role; password: string; oab_numero: string; oab_uf: string }
const VAZIO: FormValues = { login: '', nome: '', role: 'advogado', password: '', oab_numero: '', oab_uf: '' };
const UF_OPTIONS = UFS.map((uf) => ({ value: uf, label: uf }));
const ROLE_OPTIONS: { value: Role; label: string }[] = [
  { value: 'advogado', label: 'advogado' },
  { value: 'assistente', label: 'assistente' },
  { value: 'admin', label: 'admin' },
];

/** Resposta do POST /users: o usuário criado e o vínculo feito junto (ou null). */
interface UserCriado extends UserOut { vinculo: Vinculo | null }

/** Corpo do POST /users. */
interface UserCreateBody {
  login: string;
  nome: string;
  role: Role;
  password: string;
  escritorio_id?: string;
  oab_numero?: string;
  oab_uf?: string;
}

/** Corpo do POST /users: o papel advogado/assistente leva o escritório atual, se houver. */
const criarBody = (values: FormValues, office: Office | null): UserCreateBody => {
  const body: UserCreateBody = { login: values.login, nome: values.nome, role: values.role, password: values.password };
  if (office && values.role !== 'admin') body.escritorio_id = office.escritorio_id;
  if (values.role === 'advogado') { body.oab_numero = values.oab_numero; body.oab_uf = values.oab_uf; }
  return body;
};

/** Diz, no formulário, onde o novo usuário vai ficar. */
const notaVinculo = (role: Role, office: Office | null) => {
  if (role === 'admin') return 'O usuário será criado sem vínculo. Administradores não recebem vínculo.';
  if (!office) return 'Sem escritório ativo: o usuário será criado sem vínculo.';
  return `O usuário será vinculado ao escritório ${office.nome_fantasia}.`;
};

const FORM_ID = 'novo-usuario-form';

export interface NovoUsuarioModalProps {
  /** Chamado depois que o Usuário foi criado e as listas invalidadas. */
  onSuccess: () => void;
  /** Chamado quando o admin fecha o modal sem salvar. */
  onCancel: () => void;
}

export const NovoUsuarioModal: React.FC<NovoUsuarioModalProps> = ({ onSuccess, onCancel }) => {
  const qc = useQueryClient();
  const toast = useToast();
  const { currentOffice } = useCurrentOffice();
  const [apiError, setApiError] = useState<string | null>(null);
  const form = useForm<FormValues>({ defaultValues: VAZIO });
  const { handleSubmit, control } = form;
  const role = useWatch({ control, name: 'role' });

  const criar = useMutation({
    mutationFn: ({ values, office }: { values: FormValues; office: Office | null }) =>
      apiFetch<UserCriado>('/users', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(criarBody(values, office)) }),
    onSuccess: (r, { office }) => {
      toast.success(r?.vinculo && office ? `Usuário criado e vinculado a ${office.nome_fantasia}.` : 'Usuário criado.');
      void qc.invalidateQueries({ queryKey: ['entity-list', '/users'] });
      void qc.invalidateQueries({ queryKey: ['users'] });
      // O novo usuário pode ter ganho um vínculo: a lista de Vínculos (/vinculos/me, /vinculos/escritorio/...) fica velha.
      void qc.invalidateQueries({ queryKey: ['vinculos'] });
      void qc.invalidateQueries({
        predicate: ({ queryKey }) => queryKey[0] === 'entity-list' && String(queryKey[1]).startsWith('/vinculos'),
      });
      onSuccess();
    },
    onError: (e) => setApiError(apiErrorMessage(e, 'Erro ao cadastrar usuário.')),
  });
  const busy = criar.isPending;

  const onSubmit = (values: FormValues) => {
    if (busy) return;
    setApiError(null);
    criar.mutate({ values, office: currentOffice });
  };

  return (
    <Modal
      open
      onClose={onCancel}
      closeDisabled={busy}
      title="Novo Usuário"
      footer={
        <>
          <Button type="button" variant="secondary" disabled={busy} onClick={onCancel}>Cancelar</Button>
          <Button type="submit" form={FORM_ID} variant="primary" disabled={busy} aria-busy={busy}>
            {busy ? 'Salvando…' : 'Criar'}
          </Button>
        </>
      }
    >
      <FormProvider {...form}>
        <form id={FORM_ID} aria-label="Novo Usuário" noValidate onSubmit={handleSubmit(onSubmit)} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field name="login" id="novo-usuario-login" label="Login" required autoComplete="off" />
            <Field name="nome" id="novo-usuario-nome" label="Nome" required />
            <SelectField name="role" id="novo-usuario-role" label="Papel" options={ROLE_OPTIONS} />
            <Field name="password" id="novo-usuario-senha" label="Senha" type="password" required autoComplete="new-password"
              rules={{ validate: { politica: validarSenhaPolitica } }} hint={<SenhaPolicyChecklist name="password" />} />
            {role === 'advogado' && (
              <>
                <Field name="oab_numero" id="novo-usuario-oab-numero" label="OAB nº" required maxLength={20} />
                <SelectField name="oab_uf" id="novo-usuario-oab-uf" label="UF da OAB" required options={UF_OPTIONS} placeholder="Selecione" />
              </>
            )}
          </div>
          <p className="text-sm text-muted">{notaVinculo(role, currentOffice)}</p>
          {apiError && <p role="alert" className="text-error text-sm">{apiError}</p>}
        </form>
      </FormProvider>
    </Modal>
  );
};
