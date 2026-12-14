/**
 * A tela Relatórios foi absorvida por Processos (spec processos-gerar-pdf). Links
 * antigos para /relatorios?… caem em /processos com a mesma query string, então
 * os mesmos filtros e o mesmo resultado aparecem. Usa os providers reais; só o
 * fetch é falso.
 */
import { test, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import React from 'react';
import App from './App';
import { queryClient } from './lib/queryClient';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

afterEach(() => { vi.unstubAllGlobals(); queryClient.clear(); });

test('/relatorios com filtros abre Processos com os mesmos filtros', async () => {
  const fetchMock = vi.fn(async (input: RequestInfo) => {
    const path = String(input).split('?')[0];
    if (path === '/me') return json(200, { sub: 'u1', nome: 'Dra Ana', role: 'advogado' });
    if (path === '/vinculos/me') {
      return json(200, { status: 'listado', vinculos: [{ vinculo_id: 'v1', user_id: 'u1', escritorio_id: 'e1', role: 'advogado' }] });
    }
    if (path === '/escritorios/e1') {
      return json(200, { status: 'ok', escritorio: { escritorio_id: 'e1', razao_social: 'X', nome_fantasia: 'Escritório Principal', cnpj: '' } });
    }
    if (path === '/processos') return json(200, { status: 'ok', processos: [], total: 0 });
    if (path === '/clientes/c1') return json(404, { detail: 'Cliente não encontrado' });
    return json(200, { status: 'ok' });
  });
  vi.stubGlobal('fetch', fetchMock);

  render(
    <MemoryRouter initialEntries={['/relatorios?id_cliente=c1&area=Civel']}>
      <App />
    </MemoryRouter>,
  );

  // Sidebar com links = auth e vínculos já resolvidos (antes disso o conteúdo é provisório).
  await screen.findByRole('link', { name: /Clientes/ });
  expect(await screen.findByRole('heading', { name: 'Processos' })).toBeInTheDocument();
  await waitFor(() => {
    const listCalls = fetchMock.mock.calls
      .map(([input]) => new URL(String(input), 'http://x'))
      .filter((u) => u.pathname === '/processos');
    expect(listCalls.some((u) => u.searchParams.get('id_cliente') === 'c1' && u.searchParams.get('area') === 'Civel')).toBe(true);
  });
});
