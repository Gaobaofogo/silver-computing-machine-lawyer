import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { vi, beforeEach, afterEach } from 'vitest';
import Dashboard from './Dashboard';
import { useCurrentOffice } from '../../contexts/OfficeContext';

vi.mock('../../contexts/OfficeContext', () => ({
  useCurrentOffice: vi.fn(),
  useOfficeLink: () => (to: string) => to,
  OfficeProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

const okJson = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });

const PROCESSOS = [
  { processo_id: 'p1', numero_processo: '0001234-56.2026.8.06.0001', data_autua: '2026-01-10', valor_causa: '15000.50', id_area: 'Trabalhista', id_rito: 'Ordinario', status: 'Em Andamento' },
];

const TOTALS: Record<string, number> = { '/clientes': 7, '/reclamados': 3, '/processos': 12, '/movimentos': 41 };
const ENVELOPE: Record<string, string> = { '/clientes': 'clientes', '/reclamados': 'reclamados', '/processos': 'processos', '/movimentos': 'movimentos' };

const requestedUrls = (): URL[] =>
  vi.mocked(global.fetch).mock.calls.map(([input]) => new URL(String(input), 'http://localhost'));

const mockApi = (totals: Record<string, number>, recentes: unknown[]) => {
  global.fetch = vi.fn((input: RequestInfo | URL) => {
    const url = new URL(String(input), 'http://localhost');
    const key = ENVELOPE[url.pathname];
    if (!key) return Promise.resolve(okJson({ status: 'error' }, 404));
    const rows = url.searchParams.get('limit') === '0' ? [] : key === 'processos' ? recentes : [];
    return Promise.resolve(okJson({ status: 'listado', [key]: rows, total: totals[url.pathname] }));
  }) as any;
};

beforeEach(() => {
  vi.mocked(useCurrentOffice).mockReturnValue({
    offices: [],
    currentOffice: { escritorio_id: 'o1', razao_social: 'Escritório 1', nome_fantasia: 'Escritório A', cnpj: '12.345.678/0001-12', endereco: 'Av. 1', telefone: '(11) 1111-1111', email: 'contato@escritorioa.com', responsavel_id: 'u1' },
    currentVinculo: { vinculo_id: 'v1', user_id: 'u1', escritorio_id: 'o1', role: 'advogado', created_at: null },
    loading: false,
    error: null,
    setCurrentOffice: async () => {},
    refresh: async () => {},
  } as any);
  mockApi(TOTALS, PROCESSOS);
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
  test('mostra o total de cada entidade lido de requisições limit=0', async () => {
    renderDash();
    const card = async (label: string) => (await screen.findByText(label)).closest('[data-testid="summary-card"]')!;
    await waitFor(() => expect(within(screen.getByText('Total de Processos').closest('[data-testid="summary-card"]') as HTMLElement).getByText('12')).toBeInTheDocument());
    expect(within((await card('Clientes')) as HTMLElement).getByText('7')).toBeInTheDocument();
    expect(within((await card('Reclamados')) as HTMLElement).getByText('3')).toBeInTheDocument();
    expect(within((await card('Movimentações')) as HTMLElement).getByText('41')).toBeInTheDocument();

    const countRequests = requestedUrls().filter((u) => u.searchParams.get('limit') === '0').map((u) => u.pathname).sort();
    expect(countRequests).toEqual(['/clientes', '/movimentos', '/processos', '/reclamados']);
  });

  test('nunca baixa uma lista completa', async () => {
    renderDash();
    await screen.findByText('0001234-56.2026.8.06.0001');
    for (const url of requestedUrls()) {
      expect(url.searchParams.get('limit')).not.toBeNull();
    }
  });

  test('lista processos recentes (limit=5) com link para o detalhe', async () => {
    renderDash();
    const processoEl = await screen.findByText('0001234-56.2026.8.06.0001');
    const link = processoEl.closest('li')!.querySelector('a')!;
    expect(link).toHaveAttribute('href', '/processos/p1');
    expect(requestedUrls().some((u) => u.pathname === '/processos' && u.searchParams.get('limit') === '5')).toBe(true);
  });

  test('exibe EmptyState sem botão de ação quando não há dados', async () => {
    mockApi({ '/clientes': 0, '/reclamados': 0, '/processos': 0, '/movimentos': 0 }, []);
    renderDash();
    await waitFor(() => expect(screen.getByText(/Nenhum/)).toBeInTheDocument());
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
