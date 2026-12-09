import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { vi, beforeEach, afterEach } from 'vitest';
import Dashboard from '../../Dashboard';
import { useCurrentOffice } from '../../../contexts/OfficeContext';

vi.mock('../../../contexts/OfficeContext', () => ({
  useCurrentOffice: vi.fn(),
  OfficeProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

const okJson = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });

const PROCESSOS = [
  { id: 'p1', numero_processo: '0001234-56.2026.8.06.0001', data_autua: '2026-01-10', valor_causa: '15000.50', id_area: 'Trabalhista', id_rito: 'Ordinario', status: 'Em Andamento' },
];

const CLIENTES = [{ id: 'c1', nome_completo: 'Cliente Um' }];
const RECLAMADOS = [{ id: 'r1', tipo: 'pf' }];
const MOVIMENTOS = [{ id: 'm1', processo_id: 'p1', tipo: 'andamento', data_movimento: '2026-01-15' }];

beforeEach(() => {
  vi.mocked(useCurrentOffice).mockReturnValue({
    offices: [],
    currentOffice: { id: 'o1', razao_social: 'Escritório 1', nome_fantasia: 'Escritório A', cnpj: '12.345.678/0001-12', endereco: 'Av. 1', telefone: '(11) 1111-1111', email: 'contato@escritorioa.com', responsavel_id: 'u1' },
    currentVinculo: { vinculo_id: 'v1', user_id: 'u1', escritorio_id: 'o1', role: 'advogado', created_at: null },
    loading: false,
    error: null,
    setCurrentOffice: async () => {},
    refresh: async () => {},
  } as any);
  global.fetch = vi.fn((input: RequestInfo | URL) => {
    const url = new URL(String(input), 'http://localhost');
    if (url.pathname.startsWith('/dashboard-counts')) return Promise.resolve(okJson({ status: 'listado', processos: [], clientes: [], reclamados: [], movimentos: [] }));
    if (url.pathname.startsWith('/processos')) return Promise.resolve(okJson({ status: 'listado', processos: PROCESSOS }));
    if (url.pathname.startsWith('/clientes')) return Promise.resolve(okJson({ status: 'listado', clientes: CLIENTES }));
    if (url.pathname.startsWith('/reclamados')) return Promise.resolve(okJson({ status: 'listado', reclamados: RECLAMADOS }));
    if (url.pathname.startsWith('/movimentos')) return Promise.resolve(okJson({ status: 'listado', movimentos: MOVIMENTOS }));
    return Promise.resolve(okJson({ status: 'error' }, 404));
  }) as any;
});

afterEach(() => {
  vi.clearAllMocks();
});

const renderDash = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/dashboard']}>
        <Dashboard />
      </MemoryRouter>
    </QueryClientProvider>
  );
};

describe('Dashboard', () => {
  test('renderiza cards de resumo', async () => {
    renderDash();
    expect(await screen.findByText('Total de Processos')).toBeInTheDocument();
    expect(await screen.findByText('Clientes')).toBeInTheDocument();
    expect(await screen.findByText('Reclamados')).toBeInTheDocument();
    expect(await screen.findByText('Movimentações')).toBeInTheDocument();
  });

  test('lista processos recentes com link', async () => {
    renderDash();
    await waitFor(() => expect(screen.getByText('0001234-56.2026.8.06.0001')).toBeInTheDocument());
    const processoEl = screen.getByText('0001234-56.2026.8.06.0001');
    const li = processoEl.closest('li')!;
    const link = li.querySelector('a')!;
    expect(link).toHaveAttribute('href', '/processos/p1');
  });

  test('exibe EmptyState quando não há dados', async () => {
    global.fetch = vi.fn(() =>
      Promise.resolve(okJson({ status: 'listado', processos: [], clientes: [], reclamados: [], movimentos: [] }))
    ) as any;
    renderDash();
    await waitFor(() => expect(screen.getByText(/Nenhum/)).toBeInTheDocument());
  });
});
