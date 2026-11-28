import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { vi, beforeEach, afterEach } from 'vitest';
import { ClienteList } from './ClienteList';

const okJson = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });

const CLIENTES = [
  { id: 'c1', nome_completo: 'João da Silva', cpf: '123.456.789-00', estado_civil: 'Solteiro', status: 'Ativo', created_at: '2026-01-10T10:00:00-03:00' },
  { id: 'c2', nome_completo: 'Maria Oliveira', cpf: '987.654.321-00', estado_civil: 'Casado', status: 'Inativo', created_at: '2026-02-20T10:00:00-03:00' },
];

const renderList = (ui: React.ReactElement = <ClienteList />) => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/clientes']}>
        <Routes>
          <Route path="/clientes" element={ui} />
          <Route path="/clientes/:id" element={<div>detalhe-cliente-page</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
};

describe('ClienteList', () => {
  beforeEach(() => {
    global.fetch = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('/clientes')) {
        return Promise.resolve(okJson({ status: 'listado', clientes: CLIENTES }));
      }
      return Promise.resolve(okJson({ status: 'error' }, 404));
    }) as any;
  });
  afterEach(() => vi.clearAllMocks());

  test('renderiza linhas da resposta', async () => {
    renderList();
    await waitFor(() => screen.findByText('João da Silva'));
    expect(await screen.findByText('Maria Oliveira')).toBeInTheDocument();
    expect(screen.getByText('123.456.789-00')).toBeInTheDocument();
    expect(screen.getAllByText('Solteiro').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Casado').length).toBeGreaterThanOrEqual(1);
  });

  test('aplicar filtros chama apiFetch com query string correta', async () => {
    renderList();
    await waitFor(() => screen.findByText('João da Silva'));
    fireEvent.change(screen.getByLabelText(/^Nome Completo$/i), { target: { value: 'João' } });
    fireEvent.change(screen.getByLabelText(/^CPF$/i), { target: { value: '123' } });
    fireEvent.change(screen.getByLabelText(/^Estado Civil$/i), { target: { value: 'Solteiro' } });
    fireEvent.change(screen.getByLabelText(/^Status$/i), { target: { value: 'Ativo' } });
    fireEvent.change(screen.getByLabelText(/^Área$/i), { target: { value: 'Trabalhista' } });
    fireEvent.click(screen.getByRole('button', { name: /filtrar/i }));
    await waitFor(() => {
      const calls = (global.fetch as any).mock.calls.map((c: any[]) => String(c[0]));
      const hit = calls.find((u: string) => u.includes('nome_completo='));
      expect(hit).toBeTruthy();
      expect(decodeURIComponent(hit)).toContain('nome_completo=João');
      expect(decodeURIComponent(hit)).toContain('cpf=123');
      expect(decodeURIComponent(hit)).toContain('estado_civil=Solteiro');
      expect(decodeURIComponent(hit)).toContain('status=Ativo');
      expect(decodeURIComponent(hit)).toContain('area=Trabalhista');
    });
  });

  test('clique na linha navega para /clientes/:id', async () => {
    renderList();
    await waitFor(() => screen.findByText('João da Silva'));
    const cell = await screen.findByText('João da Silva');
    fireEvent.click(cell.closest('tr')!);
    expect(await screen.findByText('detalhe-cliente-page')).toBeInTheDocument();
  });

  test('quando nao ha clientes exibe mensagem', async () => {
    global.fetch = vi.fn(() => Promise.resolve(okJson({ status: 'listado', clientes: [] }))) as any;
    renderList();
    await waitFor(() => screen.findByText('Nenhum cliente encontrado.'));
  });
});