import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { vi, beforeEach, afterEach } from 'vitest';
import { ProcessoList } from './ProcessoList';
import { ToastProvider } from './ui/Toast';

const okJson = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });

const PROCESSOS = [
  { processo_id: 'p1', id_cliente: 'c1', id_reclamado: 'r1', numero_processo: '0001234-56.2026.8.06.0001',
    data_autua: '2026-01-10', valor_causa: '15000.50', id_area: 'Trabalhista', id_rito: 'Ordinario',
    status: 'Em Andamento', observacao: null, created_at: '2026-01-10T10:00:00-03:00', updated_at: '2026-01-10T10:00:00-03:00' },
  { processo_id: 'p2', id_cliente: 'c2', id_reclamado: 'r2', numero_processo: '0009999-99.2026.8.06.0001',
    data_autua: '2026-02-20', valor_causa: null, id_area: 'Civel', id_rito: 'Sumario',
    status: 'Cadastrado', observacao: null, created_at: '2026-02-20T10:00:00-03:00', updated_at: '2026-02-20T10:00:00-03:00' },
];

const renderList = (ui: React.ReactElement = <ProcessoList />) => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
      <MemoryRouter initialEntries={['/processos']}>
        <Routes>
          <Route path="/processos" element={ui} />
          <Route path="/processos/:id" element={<div>detalhe-page</div>} />
        </Routes>
      </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>
  );
};

describe('ProcessoList', () => {
  beforeEach(() => {
    global.fetch = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('/processos')) {
        if (url.includes('data_autuacao_de=2026-12-01') && url.includes('data_autuacao_ate=2026-01-01')) {
          return Promise.resolve(okJson({ detail: 'intervalo inválido' }, 400));
        }
        return Promise.resolve(okJson({ status: 'listado', processos: PROCESSOS }));
      }
      return Promise.resolve(okJson({ status: 'error' }, 404));
    }) as any;
  });
  afterEach(() => {
    vi.clearAllMocks();
  });

  test('renderiza linhas da resposta', async () => {
    renderList();
    expect(await screen.findByText('0001234-56.2026.8.06.0001')).toBeInTheDocument();
    expect(screen.getByText('0009999-99.2026.8.06.0001')).toBeInTheDocument();
    expect(screen.getByText('15000.5', { exact: false }) || screen.getByText(/15/)).toBeTruthy();
    // valor ausente → travessão
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(1);
  });

  test('aplicar filtros chama apiFetch com query string correta', async () => {
    renderList();
    await screen.findByText('0001234-56.2026.8.06.0001');
    fireEvent.change(screen.getByLabelText(/^Área$/i), { target: { value: 'Trabalhista' } });
    fireEvent.change(screen.getByLabelText(/^Rito$/i), { target: { value: 'Ordinario' } });
    fireEvent.change(screen.getByLabelText(/data autuação de/i), { target: { value: '2026-01-01' } });
    fireEvent.change(screen.getByLabelText(/data autuação até/i), { target: { value: '2026-12-31' } });
    fireEvent.change(screen.getByLabelText(/id_reclamado/i), { target: { value: 'r1' } });
    fireEvent.click(screen.getByRole('button', { name: /filtrar/i }));
    await waitFor(() => {
      const calls = (global.fetch as any).mock.calls.map((c: any[]) => String(c[0]));
      const hit = calls.find((u: string) => u.includes('area=Trabalhista'));
      expect(hit).toBeTruthy();
      expect(hit).toContain('rito=Ordinario');
      expect(hit).toContain('data_autuacao_de=2026-01-01');
      expect(hit).toContain('data_autuacao_ate=2026-12-31');
      expect(hit).toContain('id_reclamado=r1');
    });
  });

  test('erro 400 exibe alert', async () => {
    renderList();
    await screen.findByText('0001234-56.2026.8.06.0001');
    fireEvent.change(screen.getByLabelText(/data autuação de/i), { target: { value: '2026-12-01' } });
    fireEvent.change(screen.getByLabelText(/data autuação até/i), { target: { value: '2026-01-01' } });
    fireEvent.click(screen.getByRole('button', { name: /filtrar/i }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });

  test('clique na linha navega para /processos/:id', async () => {
    renderList();
    const cell = await screen.findByText('0001234-56.2026.8.06.0001');
    fireEvent.click(cell.closest('tr')!);
    expect(await screen.findByText('detalhe-page')).toBeInTheDocument();
  });
});
