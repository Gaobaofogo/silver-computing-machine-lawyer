import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { vi, beforeEach, afterEach } from 'vitest';
import { ReclamadoList } from './ReclamadoList';

const okJson = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });

const RECLAMADOS = [
  { id: 'r1', tipo: 'pf', nome: 'João da Silva', cpf: '123.456.789-00', estado_civil: 'Solteiro' },
  { id: 'r2', tipo: 'pj', razao: 'Empresa XYZ Ltda', cnpj: '123.456.780/0001-00', estado_civil: 'Viúvo' },
];

const renderList = (ui: React.ReactElement = <ReclamadoList />) => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/reclamados']}>
        <Routes>
          <Route path="/reclamados" element={ui} />
          <Route path="/reclamados/:id" element={<div>detalhe-reclamado-page</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
};

describe('ReclamadoList', () => {
  beforeEach(() => {
    global.fetch = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('/reclamados')) {
        return Promise.resolve(okJson({ status: 'listado', reclamados: RECLAMADOS }));
      }
      return Promise.resolve(okJson({ status: 'error' }, 404));
    }) as any;
  });
  afterEach(() => {
    vi.clearAllMocks();
  });

  test('renderiza linhas da resposta', async () => {
    renderList();
    await waitFor(() => screen.findByText('João da Silva'));
    expect(screen.getByText('Empresa XYZ Ltda')).toBeInTheDocument();
    expect(screen.getByText('123.456.789-00')).toBeInTheDocument();
    expect(screen.getByText('123.456.780/0001-00')).toBeInTheDocument();
  });

  test('clique na linha navega para /reclamados/:id', async () => {
    renderList();
    const cell = await screen.findByText('João da Silva');
    fireEvent.click(cell.closest('tr')!);
    expect(await screen.findByText('detalhe-reclamado-page')).toBeInTheDocument();
  });

  test('quando nao ha reclamados exibe mensagem', async () => {
    global.fetch = vi.fn(() => Promise.resolve(okJson({ status: 'listado', reclamados: [] }))) as any;
    renderList();
    await waitFor(() => screen.findByText('Nenhum reclamado encontrado.'));
  });
});
