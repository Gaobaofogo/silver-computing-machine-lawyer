import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ProcessoList } from '../../../features/processos/ProcessoList';
import { ClienteList } from '../../../features/clientes/ClienteList';
import { ReclamadoList } from '../../../features/reclamados/ReclamadoList';
import { MovimentacaoList } from '../../../features/movimentos/MovimentacaoList';
import { RelatoriosPage } from '../../RelatoriosPage';
import { toCSV, reportFilename } from '../../../lib/export';
import { ToastProvider } from '../../../ui/Toast';

const okJson = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });

const PROCESSOS = [
  { id: 'p1', numero_processo: '0001234-56.2026.8.06.0001', id_area: 'Trabalhista', id_rito: 'Ordinario', status: 'Em Andamento', data_autuacao: '2026-01-10', valor_causa: '15000.50' },
];
const CLIENTES = [{ id: 'c1', nome_completo: 'Cliente Um', cpf: '123.456.789-00', estado_civil: 'Solteiro', status: 'Ativo', area: 'Trabalhista' }];
const RECLAMADOS = [{ id: 'r1', tipo: 'pf', nome: 'Réu Um', cpf: '987.654.321-00', razao: null, cnpj: null }];
const MOVIMENTOS = [{ movimento_id: 'm1', processo_id: 'p1', descricao: 'Andamento inicial', data_movimento: '2026-01-15', tipo: 'andamento', status_novo: null }];

vi.mock('../../../contexts/OfficeContext', () => ({
  useCurrentOffice: vi.fn(),
  OfficeProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false } },
});

function renderWithProviders(ui: React.ReactElement) {
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/']}>{ui}</MemoryRouter>
    </QueryClientProvider>,
    { wrapper: ToastProvider },
  );
}

beforeEach(() => {
  global.fetch = vi.fn((input: RequestInfo | URL) => {
    const url = new URL(String(input), 'http://localhost');
    if (url.pathname === '/processos') return Promise.resolve(okJson({ processos: PROCESSOS }));
    if (url.pathname === '/clientes') return Promise.resolve(okJson({ clientes: CLIENTES }));
    if (url.pathname === '/reclamados') return Promise.resolve(okJson({ reclamados: RECLAMADOS }));
    if (url.pathname === '/movimentos') return Promise.resolve(okJson({ movimentos: MOVIMENTOS }));
    return Promise.resolve(okJson({ status: 'error' }, 404));
  }) as any;
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('Relatórios - Export CSV/PDF nos list pages', () => {
  test('ProcessoList renders Export CSV and PDF buttons', () => {
    renderWithProviders(<ProcessoList />);
    expect(screen.getByRole('button', { name: 'Exportar CSV' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Exportar PDF' })).toBeInTheDocument();
  });

  test('ClienteList renders Export CSV and PDF buttons', () => {
    renderWithProviders(<ClienteList />);
    expect(screen.getByRole('button', { name: 'Exportar CSV' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Exportar PDF' })).toBeInTheDocument();
  });

  test('ReclamadoList renders Export CSV and PDF buttons', () => {
    renderWithProviders(<ReclamadoList />);
    expect(screen.getByRole('button', { name: 'Exportar CSV' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Exportar PDF' })).toBeInTheDocument();
  });

  test('MovimentacaoList renders Export CSV and PDF buttons', () => {
    renderWithProviders(<MovimentacaoList />);
    expect(screen.getByRole('button', { name: 'Exportar CSV' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Exportar PDF' })).toBeInTheDocument();
  });
});

describe('Relatórios - Página dedicada', () => {
  test('renders entity, date range and format controls', () => {
    renderWithProviders(<RelatoriosPage />);
    expect(screen.getByLabelText('Entidade')).toBeInTheDocument();
    expect(screen.getByLabelText('Data inicial')).toBeInTheDocument();
    expect(screen.getByLabelText('Data final')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Gerar Relatório' })).toBeInTheDocument();
  });

  test('generates CSV on click', async () => {
    const createObjectURL = vi.fn(() => 'blob:mock');
    const revokeObjectURL = vi.fn();
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = revokeObjectURL;

    renderWithProviders(<RelatoriosPage />);
    const btn = await screen.findByRole('button', { name: 'Gerar Relatório' });
    await waitFor(() => {
      expect(btn).not.toBeDisabled();
    });
    fireEvent.click(btn);
    await waitFor(() => {
      expect(createObjectURL).toHaveBeenCalled();
    });
  });
});

describe('export helpers', () => {
  test('toCSV builds header + rows', () => {
    const csv = toCSV([{ a: 'x', b: 'y' }], ['a', 'b']);
    expect(csv).toBe('a,b\nx,y');
  });

  test('toCSV escapes commas and quotes', () => {
    const csv = toCSV([{ a: 'x,y', b: 'he said "hi"' }], ['a', 'b']);
    expect(csv).toBe('a,b\n"x,y","he said ""hi"""');
  });

  test('reportFilename includes entity and csv extension', () => {
    expect(reportFilename('processos', 'csv')).toMatch(/^relatorio-processos-\d{4}-\d{2}-\d{2}\.csv$/);
  });
});