/**
 * Regressão: reload infinito na tela de login.
 *
 * AuthProvider regex `/me` unconditionally on mount; quando a sessão está
 * ausente, o backend responde 401 e o handler global de apiFetch chamava
 * `window.location.assign('/login')` → reload da página → novo /me → loop.
 */
import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi, describe, test, expect, beforeEach, afterEach } from 'vitest';
import { AuthProvider, useAuth } from './useAuth';
import { LoginForm } from '../components/LoginForm';

const unauthorized = () =>
  new Response(JSON.stringify({ detail: 'nao autenticado' }), {
    status: 401,
    headers: { 'Content-Type': 'application/json' },
  });

describe('Reload infinito de login (401 no /me frio)', () => {
  let assignMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    global.fetch = vi.fn(() => Promise.resolve(unauthorized())) as any;
    assignMock = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign: assignMock, replace: assignMock });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test('cold-start: /me 401 no mount NÃO dispara location.assign("/login")', async () => {
    render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider>
          <LoginForm />
        </AuthProvider>
      </MemoryRouter>
    );
    await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/me', expect.objectContaining({ credentials: 'include' })));
    await waitFor(() => expect(assignMock).not.toHaveBeenCalled());
    expect(screen.getByRole('button', { name: /entrar|login|acessar/i })).toBeInTheDocument();
  });

  test('dados autenticados: 401 em rota de dados AINDA redireciona para /login', async () => {
    const Probe: React.FC = () => {
      const { user } = useAuth();
      return <div data-testid="probe">{user ? 'auth' : 'anon'}</div>;
    };
    const { apiFetch } = await import('../lib/api');
    render(
      <MemoryRouter initialEntries={['/processos']}>
        <AuthProvider>
          <Probe />
        </AuthProvider>
      </MemoryRouter>
    );
    await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent('anon'));
    await expect(apiFetch('/processos')).rejects.toMatchObject({ status: 401 });
    expect(assignMock).toHaveBeenCalledWith('/login');
  });
});
