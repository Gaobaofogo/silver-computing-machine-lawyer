import React from 'react';
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation, useNavigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { vi, beforeEach, afterEach } from 'vitest';
import App from '../../App';
import { MovimentacaoList } from './MovimentacaoList';
import { useAuth } from '../auth/useAuth';
import { queryClient as appQueryClient } from '../../lib/queryClient';

vi.mock('../auth/useAuth', () => ({
  AuthProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useAuth: vi.fn(),
}));

const okJson = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });

const MOVIMENTOS = [
  { movimento_id: 'm2', processo_id: 'p1', numero_processo: '0001234-56.2026.8.06.0001', tipo: 'Sentença', descricao: 'Procedente em parte', data_movimento: '2026-11-20', status_novo: null },
  { movimento_id: 'm1', processo_id: 'p2', numero_processo: '0009999-11.2026.8.06.0001', tipo: 'Petição', descricao: null, data_movimento: '2026-11-10', status_novo: null },
];

const LocationProbe: React.FC = () => {
  const location = useLocation();
  return <div data-testid="location">{decodeURIComponent(location.pathname + location.search)}</div>;
};

const renderList = (url = '/movimentacoes') => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/movimentacoes" element={<><MovimentacaoList /><LocationProbe /></>} />
          <Route path="/processos/:id" element={<div>detalhe-processo-page</div>} />
          <Route path="/publicacoes/:id" element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

// Abre a lista depois de outra página, com um botão que volta no histórico.
const renderListAfterHome = (url: string) => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const Back: React.FC = () => {
    const navigate = useNavigate();
    return <button type="button" onClick={() => navigate(-1)}>Voltar</button>;
  };
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/inicio', url]} initialIndex={1}>
        <Routes>
          <Route path="/inicio" element={<div>inicio-page</div>} />
          <Route path="/movimentacoes" element={<><MovimentacaoList /><LocationProbe /><Back /></>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

const fetchedUrls = (): string[] =>
  vi.mocked(global.fetch).mock.calls.map(([u]) => decodeURIComponent(String(u)));
const movimentosUrls = () => fetchedUrls().filter((u) => u.startsWith('/movimentos'));

// Liga timers falsos depois da primeira carga; `shouldAdvanceTime` mantém o waitFor funcionando.
const withFakeTimers = async (fn: () => Promise<void>) => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    await fn();
  } finally {
    vi.useRealTimers();
  }
};

beforeEach(() => {
  appQueryClient.clear();
  vi.mocked(useAuth).mockReturnValue({
    user: { user_id: 'u1', nome: 'Dra Ana', role: 'user' },
    isAuthenticated: true, loading: false, logoutError: null,
    login: vi.fn(), logout: vi.fn(),
  } as any);
  global.fetch = vi.fn((input: RequestInfo | URL) => {
    const url = new URL(String(input), 'http://localhost');
    if (url.pathname === '/vinculos/me') {
      return Promise.resolve(okJson({ status: 'listado', vinculos: [{ vinculo_id: 'v1', user_id: 'u1', escritorio_id: 'esc-1', role: 'advogado' }] }));
    }
    if (url.pathname.startsWith('/escritorios/')) {
      return Promise.resolve(okJson({ status: 'consultado', escritorio: { escritorio_id: 'esc-1', razao_social: 'X', nome_fantasia: 'Escritório Principal', cnpj: '' } }));
    }
    if (url.pathname === '/movimentos') return Promise.resolve(okJson({ status: 'listado', movimentos: MOVIMENTOS, total: 45 }));
    return Promise.resolve(okJson({ status: 'listado' }));
  }) as any;
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('MovimentacaoList', () => {
  test('advogado abre Movimentações pela aba de Processos', async () => {
    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <App />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole('link', { name: 'Processos' }));
    fireEvent.click(await screen.findByRole('tab', { name: 'Movimentações' }));
    expect(await screen.findByText('Sentença')).toBeInTheDocument();
  });

  test('pede a primeira página com limit/offset e mostra linhas e total', async () => {
    renderList();
    expect(await screen.findByText('Sentença')).toBeInTheDocument();
    expect(screen.getByText('0001234-56.2026.8.06.0001')).toBeInTheDocument();
    expect(screen.getByText('20/11/2026')).toBeInTheDocument();
    expect(fetchedUrls()).toContain('/movimentos?limit=20&offset=0');
    expect(screen.getByRole('navigation', { name: 'Paginação' })).toHaveTextContent('45 registros');
    expect(screen.getByRole('navigation', { name: 'Paginação' })).toHaveTextContent('Página 1 de 3');
  });

  test('não mostra botões de exportação', async () => {
    renderList();
    await screen.findByText('Sentença');
    expect(screen.queryByRole('button', { name: 'Exportar CSV' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Exportar PDF' })).not.toBeInTheDocument();
  });

  test('não tem botão Filtrar; o formulário de filtros continua acessível', async () => {
    renderList();
    await screen.findByText('Sentença');
    expect(screen.queryByRole('button', { name: /filtrar/i })).not.toBeInTheDocument();
    expect(screen.getByRole('form', { name: 'Filtros' })).toBeInTheDocument();
  });

  test('a busca é enviada à API, grava na URL e aparece como filtro ativo', async () => {
    renderList('/movimentacoes?page=2');
    await screen.findByText('Sentença');
    const campo = screen.getByLabelText('Buscar movimentações');
    fireEvent.change(campo, { target: { value: 'sentença' } });
    expect(screen.queryByRole('button', { name: 'Remover Busca: sentença' })).not.toBeInTheDocument();
    const enter = fireEvent.keyDown(campo, { key: 'Enter' });
    expect(enter).toBe(false);
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/movimentacoes\?busca=sentença$/);
    await waitFor(() => expect(fetchedUrls()).toContain('/movimentos?busca=sentença&limit=20&offset=0'));
    expect(screen.getByRole('button', { name: 'Remover Busca: sentença' })).toBeInTheDocument();
  });

  test('digitar em Tipo só filtra após a pausa, com uma requisição e o chip aparecendo depois', async () => {
    renderList('/movimentacoes?page=2');
    await screen.findByText('Sentença');
    await withFakeTimers(async () => {
      const campo = screen.getByLabelText('Tipo');
      for (const valor of ['P', 'Pe', 'Pet', 'Petição']) fireEvent.change(campo, { target: { value: valor } });
      expect(campo).toHaveValue('Petição');
      act(() => vi.advanceTimersByTime(250));
      expect(movimentosUrls().filter((u) => u.includes('tipo='))).toEqual([]);
      expect(screen.queryByRole('button', { name: 'Remover Tipo: Petição' })).not.toBeInTheDocument();
      act(() => vi.advanceTimersByTime(50));
      await waitFor(() =>
        expect(movimentosUrls().filter((u) => u.includes('tipo='))).toEqual(['/movimentos?tipo=Petição&limit=20&offset=0']),
      );
      expect(screen.getByTestId('location')).toHaveTextContent(/^\/movimentacoes\?tipo=Petição$/);
      expect(screen.getByRole('button', { name: 'Remover Tipo: Petição' })).toBeInTheDocument();
    });
  });

  test('Enter em Tipo aplica na hora sem enviar o formulário', async () => {
    renderList();
    await screen.findByText('Sentença');
    const campo = screen.getByLabelText('Tipo');
    fireEvent.change(campo, { target: { value: 'Petição' } });
    expect(fireEvent.keyDown(campo, { key: 'Enter' })).toBe(false);
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/movimentacoes\?tipo=Petição$/);
    await waitFor(() => expect(fetchedUrls()).toContain('/movimentos?tipo=Petição&limit=20&offset=0'));
  });

  test('mudar uma data aplica na hora, volta à página 1 e leva junto o texto pendente', async () => {
    renderList('/movimentacoes?page=2');
    await screen.findByText('Sentença');
    fireEvent.change(screen.getByLabelText('Data de'), { target: { value: '2026-11-01' } });
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/movimentacoes\?data_de=2026-11-01$/);
    await waitFor(() => expect(fetchedUrls()).toContain('/movimentos?data_de=2026-11-01&limit=20&offset=0'));
    fireEvent.change(screen.getByLabelText('Buscar movimentações'), { target: { value: 'sentença' } });
    fireEvent.change(screen.getByLabelText('Data até'), { target: { value: '2026-11-30' } });
    const params = Object.fromEntries(new URLSearchParams(screen.getByTestId('location').textContent!.split('?')[1]));
    expect(params).toEqual({ busca: 'sentença', data_de: '2026-11-01', data_ate: '2026-11-30' });
    await waitFor(() =>
      expect(fetchedUrls()).toContain('/movimentos?busca=sentença&data_de=2026-11-01&data_ate=2026-11-30&limit=20&offset=0'),
    );
  });

  test('remover um chip com texto pendente limpa os campos e o texto antigo não volta após a pausa', async () => {
    renderList('/movimentacoes?tipo=Petição');
    await screen.findByText('Sentença');
    await withFakeTimers(async () => {
      fireEvent.change(screen.getByLabelText('Buscar movimentações'), { target: { value: 'antigo' } });
      fireEvent.click(screen.getByRole('button', { name: 'Remover Tipo: Petição' }));
      expect(screen.getByLabelText('Tipo')).toHaveValue('');
      expect(screen.getByLabelText('Buscar movimentações')).toHaveValue('');
      act(() => vi.advanceTimersByTime(300));
      await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(/^\/movimentacoes$/));
      expect(movimentosUrls().some((u) => u.includes('antigo'))).toBe(false);
    });
  });

  test('Limpar filtros com texto pendente esvazia os campos e o texto antigo não volta após a pausa', async () => {
    renderList('/movimentacoes?data_de=2026-11-01');
    await screen.findByText('Sentença');
    await withFakeTimers(async () => {
      fireEvent.change(screen.getByLabelText('Tipo'), { target: { value: 'antigo' } });
      fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }));
      expect(screen.getByLabelText('Tipo')).toHaveValue('');
      expect(screen.getByLabelText('Data de')).toHaveValue('');
      act(() => vi.advanceTimersByTime(300));
      await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(/^\/movimentacoes$/));
      expect(movimentosUrls().some((u) => u.includes('antigo'))).toBe(false);
    });
  });

  test('filtros iniciais vêm da URL e remover um filtro ativo o tira da URL', async () => {
    renderList('/movimentacoes?tipo=Petição&data_de=2026-11-01&data_ate=2026-11-30');
    await screen.findByText('Sentença');
    expect(screen.getByLabelText('Tipo')).toHaveValue('Petição');
    expect(screen.getByLabelText('Data de')).toHaveValue('2026-11-01');
    expect(screen.getByLabelText('Data até')).toHaveValue('2026-11-30');
    expect(fetchedUrls()).toContain('/movimentos?tipo=Petição&data_de=2026-11-01&data_ate=2026-11-30&limit=20&offset=0');
    fireEvent.click(screen.getByRole('button', { name: 'Remover Tipo: Petição' }));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/movimentacoes?data_de=2026-11-01&data_ate=2026-11-30'));
    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(/^\/movimentacoes$/));
  });

  test('remover um chip troca a entrada do histórico: Voltar sai da lista', async () => {
    renderListAfterHome('/movimentacoes?tipo=Petição');
    await screen.findByText('Sentença');
    fireEvent.click(screen.getByRole('button', { name: 'Remover Tipo: Petição' }));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(/^\/movimentacoes$/));
    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(await screen.findByText('inicio-page')).toBeInTheDocument();
  });

  test('Limpar filtros troca a entrada do histórico: Voltar sai da lista', async () => {
    renderListAfterHome('/movimentacoes?tipo=Petição');
    await screen.findByText('Sentença');
    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(/^\/movimentacoes$/));
    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(await screen.findByText('inicio-page')).toBeInTheDocument();
  });

  test('próxima página grava page na URL e pede o offset seguinte', async () => {
    renderList();
    await screen.findByText('Sentença');
    fireEvent.click(screen.getByRole('button', { name: 'Próxima página' }));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/movimentacoes?page=2'));
    await waitFor(() => expect(fetchedUrls()).toContain('/movimentos?limit=20&offset=20'));
  });

  test('clicar na linha abre o Processo do movimento', async () => {
    renderList();
    fireEvent.click(await screen.findByText('Sentença'));
    expect(await screen.findByText('detalhe-processo-page')).toBeInTheDocument();
  });
});

describe('MovimentacaoList — Movimentações do DJEN', () => {
  const doDjen = { ...MOVIMENTOS[0], movimento_id: 'm3', tipo: 'Intimação', descricao: '1ª Vara · Despacho', publicacao_id: 'pub1', publicacao_cancelada: false };
  const respondeCom = (...movimentos: unknown[]) => {
    global.fetch = vi.fn(() => Promise.resolve(okJson({ status: 'listado', movimentos, total: movimentos.length }))) as any;
  };
  const linha = async (tipo: string) => (await screen.findByText(tipo)).closest('tr')!;

  test('só as do DJEN têm a marca e o link; "Cancelada" só quando a Publicação foi', async () => {
    respondeCom(doDjen, { ...doDjen, movimento_id: 'm4', tipo: 'Edital', publicacao_id: 'pub2', publicacao_cancelada: true }, MOVIMENTOS[1]);
    renderList();

    const normal = within(await linha('Intimação'));
    expect(normal.getByText('1ª Vara · Despacho')).toBeInTheDocument();
    expect(normal.getByText('DJEN')).toBeInTheDocument();
    expect(normal.queryByText('Cancelada')).not.toBeInTheDocument();
    expect(normal.getByRole('link', { name: 'Ver publicação' })).toHaveAttribute('href', '/publicacoes/pub1');

    expect(within(await linha('Edital')).getByText('Cancelada')).toBeInTheDocument();

    const digitada = within(await linha('Petição'));
    expect(digitada.queryByText('DJEN')).not.toBeInTheDocument();
    expect(digitada.queryByRole('link')).not.toBeInTheDocument();
  });

  test('o link abre a Publicação sem abrir também o Processo da linha', async () => {
    respondeCom(doDjen);
    renderList();
    fireEvent.click(await screen.findByRole('link', { name: 'Ver publicação' }));

    expect(await screen.findByTestId('location')).toHaveTextContent('/publicacoes/pub1');
    expect(screen.queryByText('detalhe-processo-page')).not.toBeInTheDocument();
  });
});
