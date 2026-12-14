/**
 * Regressão: usuário com vínculo cujo GET /escritorios/{id} falha (ex.: banco sem as
 * migrações do escritório) ficava com `offices` vazio e o NoVinculoRedirect mandava
 * toda a navegação para /welcome. Ter vínculo é o que decide, não o escritório ter
 * carregado. Usa os providers reais; só o fetch é falso.
 */
import { test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import React from 'react';
import App from './App';
import { queryClient } from './lib/queryClient';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

afterEach(() => { vi.unstubAllGlobals(); queryClient.clear(); });

test('vínculo existe mas o escritório não carrega: os links da navegação abrem as páginas, não /welcome', async () => {
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo) => {
    const path = String(input).split('?')[0];
    if (path === '/me') return json(200, { sub: 'u1', nome: 'Dra Ana', role: 'advogado' });
    if (path === '/vinculos/me') {
      return json(200, { status: 'listado', vinculos: [{ vinculo_id: 'v1', user_id: 'u1', escritorio_id: 'e1', role: 'advogado' }] });
    }
    if (path === '/escritorios/e1') return json(500, { detail: 'Internal Server Error' });
    if (path === '/processos') return json(200, { status: 'ok', processos: [], total: 0 });
    if (path === '/clientes') return json(200, { status: 'ok', clientes: [], total: 0 });
    return json(200, { status: 'ok' });
  }));

  render(<MemoryRouter initialEntries={['/processos']}><App /></MemoryRouter>);

  // Sidebar com links = auth e vínculos já resolvidos (antes disso o conteúdo é provisório).
  await screen.findByRole('link', { name: /Clientes/ });
  expect(await screen.findByRole('heading', { name: 'Processos' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('link', { name: /Clientes/ }));
  expect(await screen.findByRole('heading', { name: 'Clientes' })).toBeInTheDocument();
  expect(screen.queryByText(/Bem-vindo/)).not.toBeInTheDocument();
});
