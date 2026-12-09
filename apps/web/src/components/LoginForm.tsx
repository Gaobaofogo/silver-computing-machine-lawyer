/**
 * LoginForm — ADR-0006 (cookie HttpOnly; sem token em JS).
 *
 * Comportamento:
 *   - Envia POST /auth/login (cookie Set-Cookie SameSite=Strict) via useAuth.
 *   - Em caso de sucesso, `useAuth.login()` navega para `/processos`.
 *   - Em caso de 401, exibe `Credenciais inválidas` (rotulado `role="alert"`).
 *   - Interface atualizada com design tokens (ADR-0011).
 */
import React, { useState } from 'react';
import { FormProvider, useForm } from 'react-hook-form';
import { useAuth } from '../hooks/useAuth';
import { Field } from '../fields';

interface LoginValues {
  login: string;
  password: string;
}

export const LoginForm: React.FC = () => {
  const form = useForm<LoginValues>({ defaultValues: { login: '', password: '' } });
  const [error, setError] = useState<string | null>(null);
  const { login: doLogin } = useAuth();
  const loading = form.formState.isSubmitting;

  const submit = async ({ login, password }: LoginValues) => {
    setError(null);
    try {
      const ok = await doLogin(login.trim(), password);
      if (!ok) setError('Credenciais inválidas');
    } catch {
      setError('Erro ao entrar — tente novamente');
    }
  };

  return (
    <div className="p-6 max-w-md mx-auto bg-card rounded-2xl shadow" aria-label="LoginForm">
      <h2 className="text-2xl font-bold text-primary mb-4">Entrar no Judis</h2>
      {error && (
        <div role="alert" className="mb-3 rounded border border-error/30 bg-error/10 p-2 text-sm text-error">
          {error}
        </div>
      )}
      <FormProvider {...form}>
        <form noValidate onSubmit={form.handleSubmit(submit)} className="flex flex-col gap-3">
          <Field name="login" id="login-input" label="Identificador" required autoComplete="username" />
          <Field name="password" id="senha-input" label="Senha" type="password" required autoComplete="current-password" />
          <button type="submit" disabled={loading}
                  className="rounded-md bg-primary text-on-primary py-2 disabled:opacity-60">
            {loading ? 'Entrando…' : 'Entrar'}
          </button>
        </form>
      </FormProvider>
    </div>
  );
};
