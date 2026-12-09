import React, { useState } from 'react';
import { FormProvider, useForm } from 'react-hook-form';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiFetch, ApiError } from '../lib/api';
import type { UsersResponse, ResetSenhaResponse } from '../types/api';
import { Field, SelectField } from '../fields';
import { useToast } from './ui/Toast';

// NOTA: GET /users não retorna `id` hoje; desativar/resetar usam /users/{id ?? login}.
// Depende de follow-up no backend (UserOut incluir id UUID).

interface FormValues { login: string; nome: string; role: string; password: string }
const VAZIO: FormValues = { login: '', nome: '', role: 'advogado', password: '' };
const ROLE_OPTIONS = [
  { value: 'advogado', label: 'advogado' },
  { value: 'assistente', label: 'assistente' },
  { value: 'admin', label: 'admin' },
];
const errMsg = (e: unknown) => {
  if (e instanceof ApiError) {
    const d = (e.body as any)?.detail;
    return `${e.status}: ${typeof d === 'string' ? d : JSON.stringify(d ?? e.message)}`;
  }
  return 'Erro na operação.';
};

export const AdminUsuarios: React.FC = () => {
  const qc = useQueryClient();
  const toast = useToast();
  const [senhaTemp, setSenhaTemp] = useState<{ login: string; senha: string } | null>(null);
  const form = useForm<FormValues>({ defaultValues: VAZIO });
  const { handleSubmit, reset } = form;

  const { data, isLoading } = useQuery({ queryKey: ['users'], queryFn: () => apiFetch<UsersResponse>('/users') });

  const criar = useMutation({
    mutationFn: (v: FormValues) => apiFetch('/users', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(v) }),
    onSuccess: () => { toast.success('Usuário criado.'); reset(); void qc.invalidateQueries({ queryKey: ['users'] }); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const desativar = useMutation({
    // Backend exige UUID; UserOut não traz id — usa id ?? login (follow-up backend).
    mutationFn: (u: { id?: string; login: string }) => apiFetch(`/users/${encodeURIComponent(u.id ?? u.login)}/desativar`, { method: 'PATCH' }),
    onSuccess: () => { toast.success('Usuário desativado.'); void qc.invalidateQueries({ queryKey: ['users'] }); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const resetar = useMutation({
    mutationFn: (u: { id?: string; login: string }) => apiFetch<ResetSenhaResponse>(`/users/${encodeURIComponent(u.id ?? u.login)}/resetar-senha`, { method: 'POST' }),
    onSuccess: (r) => { setSenhaTemp({ login: r.login, senha: r.senha_temporaria }); void qc.invalidateQueries({ queryKey: ['users'] }); },
    onError: (e) => toast.error(errMsg(e)),
  });

  const users = data?.users ?? [];
  return (
    <section className="p-6 space-y-4">
      <h1 className="text-2xl font-bold text-primary">Usuários</h1>
      {senhaTemp && (
        <div role="status" className="border-2 border-warning bg-warning/10 p-3 rounded">
          <p className="font-bold">Senha temporária para {senhaTemp.login} (exibida uma única vez):</p>
          <p className="text-xl font-mono">{senhaTemp.senha}</p>
          <button onClick={() => setSenhaTemp(null)} className="underline">Ocultar</button>
        </div>
      )}
      <FormProvider {...form}>
        <form noValidate onSubmit={handleSubmit((v) => criar.mutate(v))} className="flex flex-wrap gap-2 items-end">
          <Field name="login" label="Login" required autoComplete="off" />
          <Field name="nome" label="Nome" required />
          <SelectField name="role" label="Papel" options={ROLE_OPTIONS} />
          <Field name="password" label="Senha" type="password" required autoComplete="new-password" />
          <button type="submit" className="bg-primary text-on-primary px-3 py-1 rounded">Criar</button>
        </form>
      </FormProvider>
      {isLoading ? <p>Carregando…</p> : (
        <table className="min-w-full text-sm border">
          <thead><tr>{['login','nome','role','ativo',''].map(h => <th key={h} className="border px-2 py-1 text-left">{h}</th>)}</tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.login}>
                <td className="border px-2 py-1">{u.login}</td>
                <td className="border px-2 py-1">{u.nome}</td>
                <td className="border px-2 py-1">{u.role}</td>
                <td className="border px-2 py-1">{u.ativo ? 'sim' : 'não'}</td>
                <td className="border px-2 py-1 space-x-2">
                  <button onClick={() => desativar.mutate(u)} className="underline">Desativar</button>
                  <button onClick={() => resetar.mutate(u)} className="underline">Resetar senha</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
};
