import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiFetch, ApiError } from '../lib/api';
import type { UsersResponse, ResetSenhaResponse } from '../types/api';

// NOTA: GET /users não retorna `id` hoje; desativar/resetar usam /users/{id ?? login}.
// Depende de follow-up no backend (UserOut incluir id UUID).

interface FormValues { login: string; nome: string; role: string; password: string }
const errMsg = (e: unknown) => {
  if (e instanceof ApiError) {
    const d = (e.body as any)?.detail;
    return `${e.status}: ${typeof d === 'string' ? d : JSON.stringify(d ?? e.message)}`;
  }
  return 'Erro na operação.';
};

export const AdminUsuarios: React.FC = () => {
  const qc = useQueryClient();
  const [alerta, setAlerta] = useState<string | null>(null);
  const [senhaTemp, setSenhaTemp] = useState<{ login: string; senha: string } | null>(null);
  const { register, handleSubmit, reset } = useForm<FormValues>({ defaultValues: { role: 'advogado' } });

  const { data, isLoading } = useQuery({ queryKey: ['users'], queryFn: () => apiFetch<UsersResponse>('/users') });

  const criar = useMutation({
    mutationFn: (v: FormValues) => apiFetch('/users', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(v) }),
    onSuccess: () => { setAlerta(null); reset(); void qc.invalidateQueries({ queryKey: ['users'] }); },
    onError: (e) => setAlerta(errMsg(e)),
  });
  const desativar = useMutation({
    // Backend exige UUID; UserOut não traz id — usa id ?? login (follow-up backend).
    mutationFn: (u: { id?: string; login: string }) => apiFetch(`/users/${encodeURIComponent(u.id ?? u.login)}/desativar`, { method: 'PATCH' }),
    onSuccess: () => { setAlerta(null); void qc.invalidateQueries({ queryKey: ['users'] }); },
    onError: (e) => setAlerta(errMsg(e)),
  });
  const resetar = useMutation({
    mutationFn: (u: { id?: string; login: string }) => apiFetch<ResetSenhaResponse>(`/users/${encodeURIComponent(u.id ?? u.login)}/resetar-senha`, { method: 'POST' }),
    onSuccess: (r) => { setAlerta(null); setSenhaTemp({ login: r.login, senha: r.senha_temporaria }); void qc.invalidateQueries({ queryKey: ['users'] }); },
    onError: (e) => setAlerta(errMsg(e)),
  });

  const users = data?.users ?? [];
  return (
    <section className="p-6 space-y-4">
      <h1 className="text-2xl font-bold text-primary">Usuários</h1>
      {alerta && <p role="alert" className="text-error">{alerta}</p>}
      {senhaTemp && (
        <div role="status" className="border-2 border-warning bg-warning/10 p-3 rounded">
          <p className="font-bold">Senha temporária para {senhaTemp.login} (exibida uma única vez):</p>
          <p className="text-xl font-mono">{senhaTemp.senha}</p>
          <button onClick={() => setSenhaTemp(null)} className="underline">Ocultar</button>
        </div>
      )}
      <form onSubmit={handleSubmit((v) => criar.mutate(v))} className="flex flex-wrap gap-2 items-end">
        <label className="text-sm">Login<input aria-label="login" {...register('login', { required: true })} className="block w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary" /></label>
        <label className="text-sm">Nome<input aria-label="nome" {...register('nome', { required: true })} className="block w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary" /></label>
        <label className="text-sm">Role
          <select aria-label="role" {...register('role')} className="block w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary">
            <option value="advogado">advogado</option><option value="assistente">assistente</option><option value="admin">admin</option>
          </select>
        </label>
        <label className="text-sm">Senha<input aria-label="senha" type="password" {...register('password', { required: true })} className="block w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary" /></label>
        <button type="submit" className="bg-primary text-on-primary px-3 py-1 rounded">Criar</button>
      </form>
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
