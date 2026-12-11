import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { vi, beforeEach, afterEach } from 'vitest';
import { ProcessoList } from './ProcessoList';
import { ToastProvider } from '../../ui/Toast';
import { ApiError, apiDownload } from '../../lib/api';

vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return { ...actual, apiDownload: vi.fn() };
});
const download = vi.mocked(apiDownload);

const okJson = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });

const PROCESSOS = [
  { processo_id: 'p1', id_cliente: 'c1', id_reclamado: 'r1', numero_processo: '0001234-56.2026.8.06.0001',
    data_autua: '2026-01-10', valor_causa: '15000.50', id_area: 'Trabalhista', id_rito: 'Ordinario',
    status: 'Em Andamento', observacao: null, created_at: '2026-01-10T10:00:00-03:00', updated_at: '2026-01-10T10:00:00-03:00' },
  { processo_id: 'p2', id_cliente: 'c2', id_reclamado: 'r2', numero_processo: '0009999-99.2026.8.06.0001',
    data_autua: '2026-02-20', valor_causa: null, id_area: 'Civel', id_rito: 'Sumario',
    status: 'Cadastrado', observacao: null, created_at: '2026-02-20T10:00:00-03:00', updated_at: '2026-02-20T10:00:00-03:00' },
  { processo_id: 'p3', id_cliente: 'c3', id_reclamado: 'r3', numero_processo: '0007777-77.2026.8.06.0001',
    data_autua: null, valor_causa: '1.00', id_area: 'Penal', id_rito: 'Especial',
    status: 'Concluido', observacao: null, created_at: '2026-03-01T10:00:00-03:00', updated_at: '2026-03-01T10:00:00-03:00' },
  { processo_id: 'p4', id_cliente: 'c4', id_reclamado: 'r4', numero_processo: '0008888-88.2026.8.06.0001',
    data_autua: null, valor_causa: '2.00', id_area: 'Penal', id_rito: 'Especial',
    status: 'Arquivado', observacao: null, created_at: '2026-03-02T10:00:00-03:00', updated_at: '2026-03-02T10:00:00-03:00' },
];

const LocationProbe: React.FC = () => {
  const location = useLocation();
  return <div data-testid="location">{location.pathname + location.search}</div>;
};

const fetchedUrls = (): string[] => (global.fetch as any).mock.calls.map((c: any[]) => decodeURIComponent(String(c[0])));

const renderList = (url = '/processos') => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/processos" element={<><ProcessoList /><LocationProbe /></>} />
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
        return Promise.resolve(okJson({ status: 'listado', processos: PROCESSOS, total: 45 }));
      }
      return Promise.resolve(okJson({ status: 'error' }, 404));
    }) as any;
  });
  afterEach(() => {
    vi.restoreAllMocks();
    download.mockReset();
  });

  test('pede a primeira página com limit/offset e mostra o total', async () => {
    renderList();
    expect(await screen.findByText('0001234-56.2026.8.06.0001')).toBeInTheDocument();
    expect(fetchedUrls()).toContain('/processos?limit=20&offset=0');
    const nav = screen.getByRole('navigation', { name: 'Paginação' });
    expect(nav).toHaveTextContent('45 registros');
    expect(nav).toHaveTextContent('Página 1 de 3');
  });

  test('filtros e página iniciais vêm da URL', async () => {
    renderList('/processos?area=Trabalhista&rito=Ordinario&page=2');
    expect(await screen.findByText('0001234-56.2026.8.06.0001')).toBeInTheDocument();
    expect(screen.getByLabelText(/^Área$/i)).toHaveValue('Trabalhista');
    expect(screen.getByLabelText(/^Rito$/i)).toHaveValue('Ordinario');
    expect(fetchedUrls()).toContain('/processos?area=Trabalhista&rito=Ordinario&limit=20&offset=20');
    expect(screen.getByRole('navigation', { name: 'Paginação' })).toHaveTextContent('Página 2 de 3');
  });

  test('aplicar um filtro volta para a página 1 e grava na URL', async () => {
    renderList('/processos?page=3');
    await screen.findByText('0001234-56.2026.8.06.0001');
    fireEvent.change(screen.getByLabelText(/^Área$/i), { target: { value: 'Penal' } });
    fireEvent.click(screen.getByRole('button', { name: /filtrar/i }));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(/^\/processos\?area=Penal$/));
    await waitFor(() => expect(fetchedUrls()).toContain('/processos?area=Penal&limit=20&offset=0'));
  });

  test('próxima página grava page na URL e pede o offset seguinte', async () => {
    renderList();
    await screen.findByText('0001234-56.2026.8.06.0001');
    fireEvent.click(screen.getByRole('button', { name: 'Próxima página' }));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/processos?page=2'));
    await waitFor(() => expect(fetchedUrls()).toContain('/processos?limit=20&offset=20'));
  });

  test('StatusProcesso aparece como badge com o tom e o rótulo do domínio', async () => {
    renderList();
    await screen.findByText('0001234-56.2026.8.06.0001');
    const badges = screen.getAllByTestId('status-badge');
    expect(badges.map((b) => [b.textContent, b.getAttribute('data-tone')])).toEqual([
      ['Em Andamento', 'warning'],
      ['Cadastrado', 'info'],
      ['Concluído', 'success'],
      ['Arquivado', 'neutral'],
    ]);
  });

  test('exportar CSV busca todas as linhas filtradas, sem limit', async () => {
    (URL as any).createObjectURL = vi.fn(() => 'blob:fake');
    (URL as any).revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    renderList('/processos?area=Trabalhista&page=2');
    await screen.findByText('0001234-56.2026.8.06.0001');
    fireEvent.click(screen.getByRole('button', { name: 'Exportar CSV' }));
    await waitFor(() => expect(fetchedUrls()).toContain('/processos?area=Trabalhista'));
    await waitFor(() => expect(URL.createObjectURL).toHaveBeenCalledTimes(1));
  });

  test('quando não há processos exibe o estado vazio', async () => {
    global.fetch = vi.fn(() => Promise.resolve(okJson({ status: 'listado', processos: [], total: 0 }))) as any;
    renderList();
    expect(await screen.findByText('Nenhum processo encontrado.')).toBeInTheDocument();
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
    fireEvent.change(screen.getByLabelText(/^Cliente$/i), { target: { value: 'Maria da Silva' } });
    fireEvent.change(screen.getByLabelText(/^Reclamado$/i), { target: { value: 'Construtora & Cia' } });
    fireEvent.click(screen.getByRole('button', { name: /filtrar/i }));
    await waitFor(() => {
      const calls = (global.fetch as any).mock.calls.map((c: any[]) => String(c[0]));
      const hit = calls.find((u: string) => u.includes('area=Trabalhista'));
      expect(hit).toBeTruthy();
      expect(hit).toContain('rito=Ordinario');
      expect(hit).toContain('data_autuacao_de=2026-01-01');
      expect(hit).toContain('data_autuacao_ate=2026-12-31');
      expect(hit).toContain('cliente=Maria+da+Silva');
      expect(hit).toContain('reclamado=Construtora+%26+Cia');
      expect(hit).not.toContain('id_reclamado');
    });
  });

  test('campos Cliente e Reclamado substituem id_reclamado no filtro', async () => {
    renderList();
    await screen.findByText('0001234-56.2026.8.06.0001');
    expect(screen.getByRole('textbox', { name: 'Cliente' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Reclamado' })).toBeInTheDocument();
    expect(screen.queryByLabelText(/id_reclamado/i)).not.toBeInTheDocument();
  });

  test('filtrar por nome volta para a página 1 e grava cliente/reclamado na URL', async () => {
    renderList('/processos?page=3');
    await screen.findByText('0001234-56.2026.8.06.0001');
    fireEvent.change(screen.getByLabelText(/^Cliente$/i), { target: { value: 'silva' } });
    fireEvent.change(screen.getByLabelText(/^Reclamado$/i), { target: { value: 'constru' } });
    fireEvent.click(screen.getByRole('button', { name: /filtrar/i }));
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(/^\/processos\?cliente=silva&reclamado=constru$/));
    await waitFor(() => expect(fetchedUrls()).toContain('/processos?cliente=silva&reclamado=constru&limit=20&offset=0'));
  });

  test('campos Cliente e Reclamado vêm preenchidos da URL', async () => {
    renderList('/processos?cliente=Maria%20da%20Silva&reclamado=Construtora');
    await screen.findByText('0001234-56.2026.8.06.0001');
    expect(screen.getByLabelText(/^Cliente$/i)).toHaveValue('Maria da Silva');
    expect(screen.getByLabelText(/^Reclamado$/i)).toHaveValue('Construtora');
    expect(fetchedUrls()).toContain('/processos?cliente=Maria+da+Silva&reclamado=Construtora&limit=20&offset=0');
  });

  test('exportar CSV inclui os filtros por nome', async () => {
    (URL as any).createObjectURL = vi.fn(() => 'blob:fake');
    (URL as any).revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    renderList('/processos?cliente=silva&reclamado=constru&page=2');
    await screen.findByText('0001234-56.2026.8.06.0001');
    fireEvent.click(screen.getByRole('button', { name: 'Exportar CSV' }));
    await waitFor(() => expect(fetchedUrls()).toContain('/processos?cliente=silva&reclamado=constru'));
    await waitFor(() => expect(URL.createObjectURL).toHaveBeenCalledTimes(1));
  });

  test('erro 400 exibe alert', async () => {
    renderList();
    await screen.findByText('0001234-56.2026.8.06.0001');
    fireEvent.change(screen.getByLabelText(/data autuação de/i), { target: { value: '2026-12-01' } });
    fireEvent.change(screen.getByLabelText(/data autuação até/i), { target: { value: '2026-01-01' } });
    fireEvent.click(screen.getByRole('button', { name: /filtrar/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('intervalo inválido');
  });

  test('toolbar tem "Novo Processo" e "Exportar CSV", sem "Exportar PDF"; cada linha tem o seu', async () => {
    renderList();
    await screen.findByText('0001234-56.2026.8.06.0001');
    expect(screen.getByRole('button', { name: 'Novo Processo' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Exportar CSV' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Exportar PDF' })).not.toBeInTheDocument();
    const table = screen.getByRole('table', { name: 'Processos' });
    const rowButtons = within(table).getAllByRole('button', { name: /^Exportar PDF do processo / });
    expect(rowButtons.map((b) => b.getAttribute('aria-label'))).toEqual(
      PROCESSOS.map((p) => `Exportar PDF do processo ${p.numero_processo}`));
  });

  test('"Exportar PDF" da linha baixa o relatório daquele processo e não navega', async () => {
    download.mockResolvedValue(undefined);
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    renderList();
    await screen.findByText('0001234-56.2026.8.06.0001');
    fireEvent.click(screen.getByRole('button', { name: 'Exportar PDF do processo 0009999-99.2026.8.06.0001' }));
    await waitFor(() => expect(download).toHaveBeenCalledWith('/reports/processo/p2', 'processo_p2.pdf'));
    expect(download).toHaveBeenCalledTimes(1);
    expect(print).not.toHaveBeenCalled();
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/processos$/);
    expect(screen.queryByText('detalhe-page')).not.toBeInTheDocument();
  });

  test('durante a geração a linha mostra "Gerando..." e todos os botões da linha ficam bloqueados', async () => {
    let release!: () => void;
    download.mockImplementation(() => new Promise<void>((r) => { release = r; }));
    renderList();
    await screen.findByText('0001234-56.2026.8.06.0001');
    const botao = screen.getByRole('button', { name: 'Exportar PDF do processo 0001234-56.2026.8.06.0001' });
    const table = screen.getByRole('table', { name: 'Processos' });
    fireEvent.click(botao);
    await waitFor(() => expect(botao).toHaveTextContent('Gerando...'));
    expect(botao).toHaveAttribute('aria-busy', 'true');
    expect(screen.getAllByText('Gerando...')).toHaveLength(1);
    const rowButtons = within(table).getAllByRole('button', { name: /^Exportar PDF do processo / });
    expect(rowButtons).toHaveLength(PROCESSOS.length);
    rowButtons.forEach((b) => expect(b).toBeDisabled());
    release();
    await waitFor(() => expect(botao).toHaveTextContent('Exportar PDF'));
    expect(botao).toHaveAttribute('aria-busy', 'false');
    rowButtons.forEach((b) => expect(b).toBeEnabled());
  });

  test('erro do backend aparece num alert acima da tabela e some no próximo clique', async () => {
    download.mockRejectedValueOnce(new ApiError(404, { detail: 'Processo não encontrado' }));
    renderList();
    await screen.findByText('0001234-56.2026.8.06.0001');
    const botao = screen.getByRole('button', { name: 'Exportar PDF do processo 0001234-56.2026.8.06.0001' });
    fireEvent.click(botao);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Processo não encontrado');
    const table = screen.getByRole('table', { name: 'Processos' });
    expect(alert.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await waitFor(() => expect(botao).toBeEnabled());

    let release!: () => void;
    download.mockImplementationOnce(() => new Promise<void>((r) => { release = r; }));
    fireEvent.click(botao);
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    release();
    await waitFor(() => expect(botao).toBeEnabled());
  });

  test('erro sem detail mostra a mensagem padrão', async () => {
    download.mockRejectedValueOnce(new ApiError(500, null));
    renderList();
    await screen.findByText('0001234-56.2026.8.06.0001');
    fireEvent.click(screen.getByRole('button', { name: 'Exportar PDF do processo 0001234-56.2026.8.06.0001' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Erro ao gerar o relatório do processo');
  });

  test('clique na linha navega para /processos/:id', async () => {
    renderList();
    const cell = await screen.findByText('0001234-56.2026.8.06.0001');
    fireEvent.click(cell.closest('tr')!);
    expect(await screen.findByText('detalhe-page')).toBeInTheDocument();
  });
});
