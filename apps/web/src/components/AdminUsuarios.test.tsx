import React from 'react';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { vi, beforeEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AdminUsuarios } from './AdminUsuarios';
import { ToastProvider } from './ui/Toast';

const okJson = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });

const USERS = [
  { login: 'ana', nome: 'Ana Admin', role: 'admin', ativo: true },
  { login: 'bob', nome: 'Bob Adv', role: 'advogado', ativo: true },
];

const renderIt = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
    <ToastProvider><AdminUsuarios /></ToastProvider>
  </QueryClientProvider>
);

const notifications = () => screen.getByRole('region', { name: /Notificações/ });

describe('AdminUsuarios', () => {
  beforeEach(() => {
    global.fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      if (url === '/users' && method === 'GET') return Promise.resolve(okJson({ users: USERS }));
      if (url === '/users' && method === 'POST') return Promise.resolve(okJson({ status: 'ok' }, 201));
      if (url.endsWith('/desativar')) return Promise.resolve(okJson({ detail: 'último admin ativo' }, 409));
      if (url.endsWith('/resetar-senha')) return Promise.resolve(okJson({ login: 'ana', senha_temporaria: 'TEMP123' }));
      return Promise.resolve(okJson({ detail: 'nf' }, 404));
    }) as any;
  });

  test('lista usuários e cria com POST body correto', async () => {
    renderIt();
    await waitFor(() => expect(screen.getByText('Ana Admin')).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText(/login/i), { target: { value: 'caio' } });
    fireEvent.change(screen.getByLabelText(/nome/i), { target: { value: 'Caio Novo' } });
    fireEvent.change(screen.getByLabelText(/papel/i), { target: { value: 'assistente' } });
    fireEvent.change(screen.getByLabelText(/senha/i), { target: { value: 'Secreta1!' } });
    fireEvent.click(screen.getByRole('button', { name: /criar/i }));
    await waitFor(() => {
      const post = (global.fetch as any).mock.calls.find(([u, i]: any[]) => String(u) === '/users' && i?.method === 'POST');
      expect(post).toBeTruthy();
      expect(JSON.parse(post[1].body)).toEqual({ login: 'caio', nome: 'Caio Novo', role: 'assistente', password: 'Secreta1!' });
    });
    expect(await within(notifications()).findByText('Usuário criado.')).toBeInTheDocument();
  });

  test('campos obrigatórios vazios mostram erro inline e não enviam', async () => {
    renderIt();
    await waitFor(() => expect(screen.getByText('Ana Admin')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /criar/i }));
    expect(await screen.findByText('Login: campo obrigatório.')).toBeInTheDocument();
    expect(screen.getByText('Nome: campo obrigatório.')).toBeInTheDocument();
    expect(screen.getByText('Senha: campo obrigatório.')).toBeInTheDocument();
    const post = (global.fetch as any).mock.calls.find(([u, i]: any[]) => String(u) === '/users' && i?.method === 'POST');
    expect(post).toBeUndefined();
  });

  test('desativar 409 → aviso de erro', async () => {
    renderIt();
    await waitFor(() => expect(screen.getByText('Ana Admin')).toBeInTheDocument());
    const btns = screen.getAllByRole('button', { name: /desativar/i });
    fireEvent.click(btns[0]);
    expect(await within(notifications()).findByText(/último admin/i)).toBeInTheDocument();
  });

  test('reset senha exibe senha_temporaria e oculta após ação', async () => {
    renderIt();
    await waitFor(() => expect(screen.getByText('Ana Admin')).toBeInTheDocument());
    const btns = screen.getAllByRole('button', { name: /resetar senha/i });
    fireEvent.click(btns[0]);
    await waitFor(() => expect(screen.getByText(/TEMP123/)).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /ocultar/i }));
    expect(screen.queryByText(/TEMP123/)).not.toBeInTheDocument();
  });
});
