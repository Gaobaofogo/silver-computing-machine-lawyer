import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation, useNavigate, type Location } from 'react-router-dom';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AdminAuditoria } from './AdminAuditoria';

const okJson = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });

const log = (path: string, op = 'GET') => ({
  log_id: `log-${path}`, ts: '2026-11-18T10:00:00+00:00', ip: '10.0.0.1', user_id: 'u1', role: 'admin', escritorio_id: 'e1', op, path, status_code: 200,
});

let location: Location;
const LocationProbe = () => {
  location = useLocation();
  return null;
};

const renderIt = (url = '/admin/auditoria') =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[url]}>
        <AdminAuditoria />
        <LocationProbe />
      </MemoryRouter>
    </QueryClientProvider>,
  );

// Abre a auditoria depois de outra página, com um botão que volta no histórico.
const renderAfterHome = (url: string) => {
  const Back: React.FC = () => {
    const navigate = useNavigate();
    return <button type="button" onClick={() => navigate(-1)}>Voltar</button>;
  };
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/inicio', url]} initialIndex={1}>
        <Routes>
          <Route path="/inicio" element={<div>inicio-page</div>} />
          <Route path="/admin/auditoria" element={<><AdminAuditoria /><Back /></>} />
        </Routes>
        <LocationProbe />
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

const requestedUrls = () => (global.fetch as any).mock.calls.map((c: any[]) => String(c[0]));
const buscas = () => requestedUrls().filter((u: string) => u.includes('busca='));

describe('AdminAuditoria — paginação no servidor', () => {
  beforeEach(() => {
    global.fetch = vi.fn((input: RequestInfo | URL) => {
      const url = new URL(String(input), 'http://x');
      const offset = Number(url.searchParams.get('offset') ?? 0);
      const busca = url.searchParams.get('busca');
      if (busca) return Promise.resolve(okJson({ status: 'ok', logs: [log('/processos/1', 'POST')], total: 1 }));
      const logs = offset === 0 ? [log('/clientes'), log('/reclamados')] : [log('/pagina-2')];
      return Promise.resolve(okJson({ status: 'ok', logs, total: 21 }));
    }) as any;
  });

  test('busca a primeira página com limit/offset e mostra o total', async () => {
    renderIt();
    const tabela = await screen.findByRole('table', { name: 'Auditoria' });
    expect(await within(tabela).findByText('/clientes')).toBeInTheDocument();
    expect(within(tabela).getByText('/reclamados')).toBeInTheDocument();
    expect(requestedUrls()).toContain('/admin/logs_acesso?limit=20&offset=0');
    expect(screen.getByText('21 registros')).toBeInTheDocument();
    expect(screen.getByText('Página 1 de 2')).toBeInTheDocument();
  });

  test('Próxima página pede o offset seguinte ao servidor', async () => {
    renderIt();
    await screen.findByText('/clientes');
    fireEvent.click(screen.getByRole('button', { name: 'Próxima página' }));
    expect(await screen.findByText('/pagina-2')).toBeInTheDocument();
    expect(requestedUrls()).toContain('/admin/logs_acesso?limit=20&offset=20');
    expect(screen.getByText('Página 2 de 2')).toBeInTheDocument();
  });

  test('não tem botão Filtrar; o formulário de filtros continua acessível', async () => {
    renderIt();
    await screen.findByText('/clientes');
    expect(screen.queryByRole('button', { name: 'Filtrar' })).not.toBeInTheDocument();
    expect(screen.getByRole('form', { name: 'Filtros' })).toBeInTheDocument();
  });

  test('busca por op ou path vai ao servidor após a pausa, uma vez, e volta à página 1', async () => {
    renderIt('/admin/auditoria?page=2');
    await screen.findByText('/pagina-2');
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const campo = screen.getByLabelText('Buscar (operação ou path)');
      for (const valor of ['p', 'pr', 'pro', 'processos']) fireEvent.change(campo, { target: { value: valor } });
      expect(campo).toHaveValue('processos');
      act(() => vi.advanceTimersByTime(250));
      expect(buscas()).toEqual([]);
      act(() => vi.advanceTimersByTime(50));
      expect(await screen.findByText('/processos/1')).toBeInTheDocument();
      expect(buscas()).toEqual(['/admin/logs_acesso?busca=processos&limit=20&offset=0']);
      expect(location.search).toBe('?busca=processos');
    } finally {
      vi.useRealTimers();
    }
  });

  test('Enter aplica a busca na hora, sem recarregar a página', async () => {
    renderIt();
    await screen.findByText('/clientes');
    const campo = screen.getByLabelText('Buscar (operação ou path)');
    fireEvent.change(campo, { target: { value: 'processos' } });
    const enviado = fireEvent.submit(screen.getByRole('form', { name: 'Filtros' }));
    expect(enviado).toBe(false);
    expect(buscas()).toEqual(['/admin/logs_acesso?busca=processos&limit=20&offset=0']);
    expect(await screen.findByText('/processos/1')).toBeInTheDocument();
  });

  test('limpar o campo traz de volta a lista sem filtro', async () => {
    renderIt('/admin/auditoria?busca=processos');
    expect(await screen.findByText('/processos/1')).toBeInTheDocument();
    const campo = screen.getByLabelText('Buscar (operação ou path)');
    expect(campo).toHaveValue('processos');
    fireEvent.change(campo, { target: { value: '' } });
    expect(await screen.findByText('/clientes', {}, { timeout: 2000 })).toBeInTheDocument();
    expect(location.search).toBe('');
  });

  test('Limpar filtros fica visível e habilitado mesmo sem filtro', async () => {
    renderIt();
    await screen.findByText('/clientes');
    expect(screen.getByRole('button', { name: 'Limpar filtros' })).toBeEnabled();
  });

  test('Limpar filtros esvazia a busca, pede a lista sem filtro a partir da página 1 e limpa a URL', async () => {
    renderIt('/admin/auditoria?busca=processos&page=2');
    await screen.findByText('/processos/1');
    (global.fetch as any).mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }));
    expect(screen.getByLabelText('Buscar (operação ou path)')).toHaveValue('');
    expect(await screen.findByText('/clientes')).toBeInTheDocument();
    expect(requestedUrls()).toEqual(['/admin/logs_acesso?limit=20&offset=0']);
    expect(location.search).toBe('');
  });

  test('Limpar filtros troca a entrada do histórico: Voltar sai da lista', async () => {
    renderAfterHome('/admin/auditoria?busca=processos');
    await screen.findByText('/processos/1');
    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }));
    await waitFor(() => expect(location.search).toBe(''));
    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(await screen.findByText('inicio-page')).toBeInTheDocument();
  });

  test('Limpar filtros com busca pendente esvazia o campo e a busca antiga não volta após a pausa', async () => {
    renderIt('/admin/auditoria?page=2');
    await screen.findByText('/pagina-2');
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const campo = screen.getByLabelText('Buscar (operação ou path)');
      fireEvent.change(campo, { target: { value: 'antigo' } });
      fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }));
      expect(campo).toHaveValue('');
      act(() => { vi.advanceTimersByTime(300); });
      expect(await screen.findByText('/clientes')).toBeInTheDocument();
      expect(campo).toHaveValue('');
      expect(location.search).toBe('');
      expect(buscas()).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  test('erro da API aparece no estado de erro da tabela', async () => {
    global.fetch = vi.fn(() => Promise.resolve(okJson({ detail: 'falhou' }, 500))) as any;
    renderIt();
    expect(await screen.findByRole('alert')).toHaveTextContent('falhou');
  });
});
