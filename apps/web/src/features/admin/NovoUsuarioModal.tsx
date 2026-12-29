/**
 * NovoUsuarioModal — cadastro de Usuário em modal sobre /admin/usuarios
 * (spec docs/specs/usuarios-cadastro-modal.md). O Usuário nasce sempre vinculado ao
 * Escritório ativo; admins são criados só no servidor
 * (spec docs/specs/usuarios-e-escritorios-do-admin.md).
 */
import React, { useState } from 'react';
import { FormProvider, useForm, useWatch } from 'react-hook-form';
import { useMutation } from '@tanstack/react-query';
import type { UserOut } from './useUsers';
import { apiErrorMessage, apiFetch } from '../../lib/api';
import { VINCULO_PAPEL_OPTIONS } from '../../lib/format';
import { UF_OPTIONS } from '../../types/api';
import { Field, SelectField } from '../../fields';
import { Button } from '../../ui/Button';
import { Modal } from '../../ui/Modal';
import { useToast } from '../../ui/Toast';
import type { Vinculo } from '../../contexts/OfficeContext';
import { validarSenhaPolitica } from '../../lib/validators';
import { OfficeName, type ActiveOffice } from './activeOffice';
import { SenhaPolicyChecklist } from './SenhaPolicyChecklist';

interface FormValues { login: string; nome: string; role: Vinculo['role']; password: string; oab_numero: string; oab_uf: string }
const VAZIO: FormValues = { login: '', nome: '', role: 'advogado', password: '', oab_numero: '', oab_uf: '' };

/** Resposta do POST /users: o usuário criado e o vínculo feito junto. */
interface UserCriado extends UserOut { vinculo: Vinculo }

/** Corpo do POST /users. */
interface UserCreateBody {
  login: string;
  nome: string;
  role: Vinculo['role'];
  password: string;
  escritorio_id: string;
  oab_numero?: string;
  oab_uf?: string;
}

/** Só o papel advogado leva a OAB. */
const criarBody = (values: FormValues, office: ActiveOffice): UserCreateBody => {
  const body: UserCreateBody = {
    login: values.login, nome: values.nome, role: values.role, password: values.password, escritorio_id: office.id,
  };
  if (values.role === 'advogado') { body.oab_numero = values.oab_numero; body.oab_uf = values.oab_uf; }
  return body;
};

const FORM_ID = 'novo-usuario-form';

export interface NovoUsuarioModalProps {
  /** O Escritório ativo, a que o novo Usuário é vinculado. */
  office: ActiveOffice;
  /** Chamado depois que o Usuário foi criado, com o Vínculo feito junto; quem abre o modal recarrega as listas. */
  onSuccess: (vinculo: Vinculo) => void;
  /** Chamado quando o admin fecha o modal sem salvar. */
  onCancel: () => void;
}

export const NovoUsuarioModal: React.FC<NovoUsuarioModalProps> = ({ office, onSuccess, onCancel }) => {
  const toast = useToast();
  const [apiError, setApiError] = useState<string | null>(null);
  const form = useForm<FormValues>({ defaultValues: VAZIO });
  const { handleSubmit, control } = form;
  const role = useWatch({ control, name: 'role' });

  const criar = useMutation({
    mutationFn: (values: FormValues) =>
      apiFetch<UserCriado>('/users', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(criarBody(values, office)) }),
    onSuccess: ({ vinculo }) => {
      toast.success(`Usuário criado e vinculado ${office.name ? `a ${office.name}` : 'ao escritório ativo'}.`);
      onSuccess(vinculo);
    },
    onError: (e) => setApiError(apiErrorMessage(e, 'Erro ao cadastrar usuário.')),
  });
  const busy = criar.isPending;

  // Toda tentativa de Criar apaga o erro anterior da API, mesmo quando a validação do formulário barra o envio.
  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    setApiError(null);
    return handleSubmit(onSubmit)(e);
  };

  const onSubmit = (values: FormValues) => {
    if (busy) return;
    criar.mutate(values);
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
        <form id={FORM_ID} aria-label="Novo Usuário" noValidate onSubmit={submit} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field name="login" id="novo-usuario-login" label="Login" required autoComplete="off" />
            <Field name="nome" id="novo-usuario-nome" label="Nome" required />
            <SelectField name="role" id="novo-usuario-role" label="Papel" options={VINCULO_PAPEL_OPTIONS} />
            <Field name="password" id="novo-usuario-senha" label="Senha" type="password" required autoComplete="new-password"
              rules={{ validate: { politica: validarSenhaPolitica } }} hint={<SenhaPolicyChecklist />} />
            {role === 'advogado' && (
              <>
                <Field name="oab_numero" id="novo-usuario-oab-numero" label="OAB nº" required maxLength={20} />
                <SelectField name="oab_uf" id="novo-usuario-oab-uf" label="UF da OAB" required options={UF_OPTIONS} placeholder="Selecione" />
              </>
            )}
          </div>
          <p className="text-sm text-muted">O usuário será vinculado ao escritório <OfficeName office={office} />.</p>
          {apiError && <p role="alert" className="text-error text-sm">{apiError}</p>}
        </form>
      </FormProvider>
    </Modal>
  );
};
