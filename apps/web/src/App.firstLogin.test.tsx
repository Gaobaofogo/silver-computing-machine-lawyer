/**
 * Regressão: no primeiro login (sem refresh) o OfficeProvider guardava os vínculos
 * carregados antes da autenticação (401 → nenhum) e o NoVinculoRedirect mandava o
 * usuário para /welcome, deixando o conteúdo em branco e a navegação sem efeito.
 * Usa os providers reais; só o fetch é falso.
 */
import { test, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import React from 'react';
import App from './App';
import { queryClient } from './lib/queryClient';

let loggedIn = false;
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

beforeEach(() => {
  loggedIn = false;
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo, init?: RequestInit) => {
    const url = String(input);
    if (url === '/auth/login' && init?.method === 'POST') { loggedIn = true; return json(200, { status: 'ok' }); }
    if (!loggedIn) return json(401, { detail: 'não autenticado' });
    if (url === '/me') return json(200, { sub: 'u1', nome: 'Dra Ana', role: 'advogado' });
    if (url === '/vinculos/me') {
      return json(200, { status: 'ok', vinculos: [{ vinculo_id: 'v1', user_id: 'u1', escritorio_id: 'e1', role: 'advogado' }] });
    }
    if (url === '/escritorios/e1') {
      return json(200, { status: 'ok', escritorio: { escritorio_id: 'e1', razao_social: 'X', nome_fantasia: 'Esc X', cnpj: '' } });
    }
    const path = url.split('?')[0];
    if (path === '/processos') return json(200, { status: 'ok', processos: [], total: 0 });
    if (path === '/clientes') return json(200, { status: 'ok', clientes: [], total: 0 });
    return json(200, { status: 'ok' });
  }));
});
afterEach(() => { vi.unstubAllGlobals(); queryClient.clear(); });

test('primeiro login sem refresh: mostra o Dashboard e a navegação funciona', async () => {
  render(<MemoryRouter initialEntries={['/login']}><App /></MemoryRouter>);
  fireEvent.change(await screen.findByLabelText(/Identificador/), { target: { value: 'ana' } });
  fireEvent.change(screen.getByLabelText(/Senha/), { target: { value: 'pw' } });
  fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));

  expect(await screen.findByRole('heading', { level: 1, name: 'Dashboard' })).toBeInTheDocument();
  // O painel de fato foi pedido (não só o cabeçalho antes do fetch resolver).
  await waitFor(() => expect(vi.mocked(fetch).mock.calls.some(([u]) => String(u).startsWith('/painel'))).toBe(true));
  fireEvent.click(screen.getByRole('link', { name: 'Partes' }));
  expect(await screen.findByRole('heading', { name: 'Partes' })).toBeInTheDocument();
});
