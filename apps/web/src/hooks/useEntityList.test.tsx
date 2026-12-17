import React from 'react';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { useEntityList, type EntityList, type UseEntityListOptions } from './useEntityList';

interface Pessoa {
  id: string;
  nome: string;
  status: string;
}
interface PessoasResponse {
  status: string;
  pessoas: Pessoa[];
  total?: number;
}

const okJson = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });

const fetched = (): string[] => (global.fetch as ReturnType<typeof vi.fn>).mock.calls.map((c) => String(c[0]));

const SERVER: UseEntityListOptions<Pessoa, PessoasResponse> = {
  endpoint: '/pessoas',
  filters: ['nome', 'status'],
  selectRows: (body) => body.pessoas,
};

const setup = <TRow, TBody>(options: UseEntityListOptions<TRow, TBody>, url = '/pessoas') => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[url]}>{children}</MemoryRouter>
    </QueryClientProvider>
  );
  return renderHook(() => ({ list: useEntityList(options), location: useLocation() }), { wrapper });
};

describe('useEntityList — modo servidor', () => {
  beforeEach(() => {
    global.fetch = vi.fn(() =>
      Promise.resolve(okJson({ status: 'listado', pessoas: [{ id: 'p1', nome: 'Ana', status: 'Ativo' }], total: 45 })),
    ) as unknown as typeof fetch;
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  test('lê filtros e página da URL e pede a página com limit/offset', async () => {
    const { result } = setup(SERVER, '/pessoas?nome=Ana&page=2');
    await waitFor(() => expect(result.current.list.isLoading).toBe(false));
    expect(fetched()).toEqual(['/pessoas?nome=Ana&limit=20&offset=20']);
    expect(result.current.list.filters).toEqual({ nome: 'Ana', status: '' });
    expect(result.current.list.page).toBe(2);
    expect(result.current.list.rows).toEqual([{ id: 'p1', nome: 'Ana', status: 'Ativo' }]);
    expect(result.current.list.total).toBe(45);
    expect(result.current.list.pageCount).toBe(3);
  });

  test('mudar um filtro grava na URL e volta para a página 1', async () => {
    const { result } = setup(SERVER, '/pessoas?nome=Ana&page=3');
    act(() => result.current.list.setFilters({ status: 'Inativo' }));
    expect(new URLSearchParams(result.current.location.search).get('status')).toBe('Inativo');
    expect(new URLSearchParams(result.current.location.search).get('nome')).toBe('Ana');
    expect(new URLSearchParams(result.current.location.search).has('page')).toBe(false);
    expect(result.current.list.page).toBe(1);
    await waitFor(() => expect(fetched()).toContain('/pessoas?nome=Ana&status=Inativo&limit=20&offset=0'));
  });

  test('setFilters com replace troca a entrada do histórico e volta para a página 1', () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/inicio', '/pessoas?nome=Ana&page=3']} initialIndex={1}>{children}</MemoryRouter>
      </QueryClientProvider>
    );
    const { result } = renderHook(
      () => ({ list: useEntityList(SERVER), location: useLocation(), navigate: useNavigate() }),
      { wrapper },
    );
    act(() => result.current.list.setFilters({ nome: 'Bia' }, { replace: true }));
    expect(result.current.location.search).toBe('?nome=Bia');
    expect(result.current.list.page).toBe(1);
    act(() => result.current.navigate(-1));
    expect(result.current.location.pathname).toBe('/inicio');
  });

  test('setFilters sem replace empilha uma entrada no histórico', () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/inicio', '/pessoas?nome=Ana']} initialIndex={1}>{children}</MemoryRouter>
      </QueryClientProvider>
    );
    const { result } = renderHook(
      () => ({ list: useEntityList(SERVER), location: useLocation(), navigate: useNavigate() }),
      { wrapper },
    );
    act(() => result.current.list.setFilters({ nome: 'Bia' }));
    act(() => result.current.navigate(-1));
    expect(result.current.location.pathname + result.current.location.search).toBe('/pessoas?nome=Ana');
  });

  test('clearFilters sempre troca a entrada do histórico', () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/inicio', '/pessoas?nome=Ana&page=3']} initialIndex={1}>{children}</MemoryRouter>
      </QueryClientProvider>
    );
    const { result } = renderHook(
      () => ({ list: useEntityList(SERVER), location: useLocation(), navigate: useNavigate() }),
      { wrapper },
    );
    act(() => result.current.list.clearFilters());
    expect(result.current.location.search).toBe('');
    act(() => result.current.navigate(-1));
    expect(result.current.location.pathname).toBe('/inicio');
  });

  test('filtro vazio sai da URL', () => {
    const { result } = setup(SERVER, '/pessoas?nome=Ana');
    act(() => result.current.list.setFilters({ nome: '' }));
    expect(result.current.location.search).toBe('');
  });

  test('setPage grava a página na URL mantendo os filtros', async () => {
    const { result } = setup(SERVER, '/pessoas?status=Ativo');
    act(() => result.current.list.setPage(2));
    expect(result.current.location.search).toBe('?status=Ativo&page=2');
    await waitFor(() => expect(fetched()).toContain('/pessoas?status=Ativo&limit=20&offset=20'));
  });

  test('página inválida na URL vira 1', async () => {
    const { result } = setup(SERVER, '/pessoas?page=abc');
    expect(result.current.list.page).toBe(1);
    await waitFor(() => expect(fetched()).toEqual(['/pessoas?limit=20&offset=0']));
  });

  test('fetchAll busca todas as linhas filtradas, sem limit', async () => {
    const { result } = setup(SERVER, '/pessoas?nome=Ana&page=2');
    await waitFor(() => expect(result.current.list.isLoading).toBe(false));
    const all = await result.current.list.fetchAll();
    expect(fetched()).toContain('/pessoas?nome=Ana');
    expect(all).toEqual([{ id: 'p1', nome: 'Ana', status: 'Ativo' }]);
  });

  test('erro da API fica em error', async () => {
    global.fetch = vi.fn(() => Promise.resolve(okJson({ detail: 'boom' }, 500))) as unknown as typeof fetch;
    const { result } = setup(SERVER);
    await waitFor(() => expect(result.current.list.error).toBeTruthy());
    expect(result.current.list.rows).toEqual([]);
  });
});

describe('useEntityList — modo cliente', () => {
  const TODOS: Pessoa[] = Array.from({ length: 25 }, (_, i) => ({
    id: `p${i + 1}`,
    nome: `Pessoa ${String(i + 1).padStart(2, '0')}`,
    status: i % 5 === 0 ? 'Inativo' : 'Ativo',
  }));
  const CLIENT: UseEntityListOptions<Pessoa, PessoasResponse> = {
    ...SERVER,
    mode: 'client',
    matches: (p, f) => (!f.status || p.status === f.status) && (!f.nome || p.nome.includes(f.nome)),
  };

  beforeEach(() => {
    global.fetch = vi.fn(() => Promise.resolve(okJson({ status: 'listado', pessoas: TODOS }))) as unknown as typeof fetch;
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  test('busca tudo uma vez e pagina em memória', async () => {
    const { result } = setup(CLIENT, '/pessoas?page=2');
    await waitFor(() => expect(result.current.list.isLoading).toBe(false));
    expect(fetched()).toEqual(['/pessoas']);
    expect(result.current.list.total).toBe(25);
    expect(result.current.list.pageCount).toBe(2);
    expect(result.current.list.rows.map((p) => p.id)).toEqual(['p21', 'p22', 'p23', 'p24', 'p25']);
  });

  test('filtra em memória sem refazer a requisição', async () => {
    const { result } = setup(CLIENT);
    await waitFor(() => expect(result.current.list.isLoading).toBe(false));
    act(() => result.current.list.setFilters({ status: 'Inativo' }));
    expect(result.current.list.total).toBe(5);
    expect(result.current.list.rows.map((p) => p.id)).toEqual(['p1', 'p6', 'p11', 'p16', 'p21']);
    expect(fetched()).toEqual(['/pessoas']);
    expect(await result.current.list.fetchAll()).toHaveLength(5);
  });
});

describe('useEntityList — resposta sem lista', () => {
  const html = () => new Response('<!doctype html><html></html>', { status: 200, headers: { 'Content-Type': 'text/html' } });

  beforeEach(() => {
    global.fetch = vi.fn(() => Promise.resolve(html())) as unknown as typeof fetch;
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  test.each([
    ['servidor', SERVER],
    ['cliente', { ...SERVER, mode: 'client' as const }],
  ])('modo %s: vira erro da lista em vez de quebrar a tela', async (_modo, options) => {
    const { result } = setup(options);
    await waitFor(() => expect(result.current.list.error).toBeInstanceOf(Error));
    expect(result.current.list.rows).toEqual([]);
    expect(result.current.list.total).toBe(0);
  });
});

describe('useEntityList — desligado', () => {
  beforeEach(() => {
    global.fetch = vi.fn(() => Promise.resolve(okJson({ status: 'listado', pessoas: [] }))) as unknown as typeof fetch;
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  test.each([
    ['servidor', SERVER],
    ['cliente', { ...SERVER, mode: 'client' as const }],
  ])('modo %s com enabled false não faz requisição e não fica carregando', async (_modo, options) => {
    const { result } = setup({ ...options, enabled: false });
    await new Promise((r) => setTimeout(r, 20));
    expect(fetched()).toEqual([]);
    expect(result.current.list.isLoading).toBe(false);
    expect(result.current.list.rows).toEqual([]);
  });
});

describe('useEntityList — filtros instantâneos', () => {
  const setupHistory = (url = '/pessoas?nome=Ana&page=3') => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/inicio', url]} initialIndex={1}>{children}</MemoryRouter>
      </QueryClientProvider>
    );
    return renderHook(
      () => ({ list: useEntityList(SERVER), location: useLocation(), navigate: useNavigate() }),
      { wrapper },
    );
  };

  beforeEach(() => {
    vi.useFakeTimers();
    global.fetch = vi.fn(() => Promise.resolve(okJson({ status: 'listado', pessoas: [] }))) as unknown as typeof fetch;
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  test('edição imediata grava na URL com replace e volta para a página 1', () => {
    const { result } = setupHistory();
    act(() => result.current.list.editFilters({ status: 'Ativo' }));
    expect(result.current.location.search).toBe('?nome=Ana&status=Ativo');
    expect(result.current.list.filterInputs).toEqual({ nome: 'Ana', status: 'Ativo' });
    act(() => result.current.navigate(-1));
    expect(result.current.location.pathname).toBe('/inicio');
  });

  test('edição com debounce mostra o valor na hora e só grava na URL após 300 ms de pausa', () => {
    const { result } = setupHistory();
    act(() => result.current.list.editFilters({ nome: 'B' }, { debounce: true }));
    expect(result.current.list.filterInputs).toEqual({ nome: 'B', status: '' });
    expect(result.current.list.filters.nome).toBe('Ana');
    act(() => vi.advanceTimersByTime(200));
    act(() => result.current.list.editFilters({ nome: 'Bi' }, { debounce: true }));
    act(() => vi.advanceTimersByTime(299));
    expect(result.current.location.search).toBe('?nome=Ana&page=3');
    expect(result.current.list.filterInputs.nome).toBe('Bi');
    act(() => vi.advanceTimersByTime(1));
    expect(result.current.location.search).toBe('?nome=Bi');
    expect(result.current.list.filters.nome).toBe('Bi');
    expect(result.current.list.filterInputs.nome).toBe('Bi');
    act(() => result.current.navigate(-1));
    expect(result.current.location.pathname).toBe('/inicio');
  });

  test('edição imediata aplica também o texto pendente, numa só escrita', () => {
    const { result } = setupHistory();
    act(() => result.current.list.editFilters({ nome: 'Bia' }, { debounce: true }));
    act(() => result.current.list.editFilters({ status: 'Ativo' }));
    expect(result.current.location.search).toBe('?nome=Bia&status=Ativo');
    act(() => result.current.navigate(-1));
    expect(result.current.location.pathname).toBe('/inicio');
    act(() => result.current.navigate(1));
    act(() => vi.advanceTimersByTime(300));
    expect(result.current.location.search).toBe('?nome=Bia&status=Ativo');
  });

  test('tecla digitada logo após a pausa aplicar o texto não se perde e é aplicada após a própria pausa', () => {
    const { result } = setupHistory();
    act(() => result.current.list.editFilters({ nome: 'Bi' }, { debounce: true }));
    // O timer grava `Bi` na URL; antes do React reagir à nova URL, chega outra tecla.
    act(() => {
      vi.advanceTimersByTime(300);
      result.current.list.editFilters({ nome: 'Bia' }, { debounce: true });
    });
    expect(result.current.location.search).toBe('?nome=Bi');
    expect(result.current.list.filterInputs.nome).toBe('Bia');
    act(() => vi.advanceTimersByTime(300));
    expect(result.current.location.search).toBe('?nome=Bia');
    expect(result.current.list.filters.nome).toBe('Bia');
  });

  test('flushFilters aplica o texto pendente na hora', () => {
    const { result } = setupHistory();
    act(() => result.current.list.editFilters({ nome: 'Bia' }, { debounce: true }));
    act(() => result.current.list.flushFilters());
    expect(result.current.location.search).toBe('?nome=Bia');
    expect(result.current.list.filters.nome).toBe('Bia');
  });

  describe('filterFormProps', () => {
    const renderForm = () => {
      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      const seen: { search?: string } = {};
      const Form = () => {
        const list = useEntityList(SERVER);
        seen.search = useLocation().search;
        return (
          <form aria-label="Filtros" {...list.filterFormProps}>
            <input aria-label="Nome" value={list.filterInputs.nome}
                   onChange={(e) => list.editFilters({ nome: e.target.value }, { debounce: true })} />
            <input aria-label="Status" value={list.filterInputs.status}
                   onChange={(e) => list.editFilters({ status: e.target.value }, { debounce: true })} />
          </form>
        );
      };
      render(
        <QueryClientProvider client={qc}>
          <MemoryRouter initialEntries={['/pessoas']}><Form /></MemoryRouter>
        </QueryClientProvider>,
      );
      return seen;
    };

    test('Enter num campo aplica o texto pendente na hora, sem envio nativo', () => {
      const seen = renderForm();
      fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Bia' } });
      const notPrevented = fireEvent.keyDown(screen.getByLabelText('Nome'), { key: 'Enter' });
      expect(notPrevented).toBe(false);
      expect(seen.search).toBe('?nome=Bia');
    });

    test('envio do formulário aplica o texto pendente e não recarrega', () => {
      const seen = renderForm();
      fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'Ativo' } });
      const notPrevented = fireEvent.submit(screen.getByRole('form', { name: 'Filtros' }));
      expect(notPrevented).toBe(false);
      expect(seen.search).toBe('?status=Ativo');
    });

    test('outras teclas não aplicam o texto pendente', () => {
      const seen = renderForm();
      fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Bia' } });
      fireEvent.keyDown(screen.getByLabelText('Nome'), { key: 'a' });
      expect(seen.search).toBe('');
    });

    test('desliga a validação nativa', () => {
      renderForm();
      expect(screen.getByRole('form', { name: 'Filtros' })).toHaveAttribute('novalidate');
    });
  });

  test('setFilters descarta o texto pendente e os campos voltam a seguir a URL', () => {
    const { result } = setupHistory();
    act(() => result.current.list.editFilters({ nome: 'Bia' }, { debounce: true }));
    act(() => result.current.list.setFilters({ status: 'Ativo' }, { replace: true }));
    expect(result.current.list.filterInputs).toEqual({ nome: 'Ana', status: 'Ativo' });
    act(() => vi.advanceTimersByTime(300));
    expect(result.current.location.search).toBe('?nome=Ana&status=Ativo');
  });

  test('clearFilters descarta o texto pendente e esvazia os campos', () => {
    const { result } = setupHistory();
    act(() => result.current.list.editFilters({ nome: 'Bia' }, { debounce: true }));
    act(() => result.current.list.clearFilters());
    expect(result.current.list.filterInputs).toEqual({ nome: '', status: '' });
    act(() => vi.advanceTimersByTime(300));
    expect(result.current.location.search).toBe('');
  });

  test('mudança externa da URL descarta o texto pendente e os campos seguem a URL', () => {
    const { result } = setupHistory();
    act(() => result.current.list.editFilters({ nome: 'Bia' }, { debounce: true }));
    act(() => result.current.navigate('/pessoas?status=Inativo'));
    expect(result.current.list.filterInputs).toEqual({ nome: '', status: 'Inativo' });
    act(() => vi.advanceTimersByTime(300));
    expect(result.current.location.search).toBe('?status=Inativo');
  });

  test('desmontar com texto pendente não grava a URL', () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const seen: { list?: EntityList<Pessoa>; search?: string } = {};
    const Lista = () => {
      seen.list = useEntityList(SERVER);
      return null;
    };
    const Pagina = ({ lista }: { lista: boolean }) => {
      seen.search = useLocation().search;
      return lista ? <Lista /> : null;
    };
    const tree = (lista: boolean) => (
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/pessoas?nome=Ana']}>
          <Pagina lista={lista} />
        </MemoryRouter>
      </QueryClientProvider>
    );
    const { rerender } = render(tree(true));
    act(() => seen.list!.editFilters({ nome: 'Bia' }, { debounce: true }));
    rerender(tree(false));
    act(() => vi.advanceTimersByTime(300));
    expect(seen.search).toBe('?nome=Ana');
  });
});

describe('useEntityList — página além da última', () => {
  const pessoas = (n: number): Pessoa[] => Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, nome: `Pessoa ${i + 1}`, status: 'Ativo' }));
  /** A API de verdade: só as linhas da página pedida, e o total mesmo além da última. */
  const servir = (todas: () => Pessoa[], comTotal = true) => {
    global.fetch = vi.fn((input: RequestInfo | URL) => {
      const params = new URL(String(input), 'http://x').searchParams;
      const offset = Number(params.get('offset') ?? 0);
      const limit = params.has('limit') ? Number(params.get('limit')) : undefined;
      const linhas = todas().slice(offset, limit && offset + limit);
      return Promise.resolve(okJson({ status: 'ok', pessoas: linhas, ...(comTotal && { total: todas().length }) }));
    }) as unknown as typeof fetch;
  };
  /** Monta a lista depois de /inicio e guarda o que cada render mostrou. */
  const montar = (options: UseEntityListOptions<Pessoa, PessoasResponse>, url: string) => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const vazias: string[] = [];
    const hook = renderHook(
      (props: UseEntityListOptions<Pessoa, PessoasResponse>) => {
        const list = useEntityList(props);
        const location = useLocation();
        if (!list.isLoading && !list.error && list.rows.length === 0) vazias.push(location.search);
        return { list, location, navigate: useNavigate() };
      },
      {
        initialProps: options,
        wrapper: ({ children }) => (
          <QueryClientProvider client={qc}>
            <MemoryRouter initialEntries={['/inicio', url]} initialIndex={1}>{children}</MemoryRouter>
          </QueryClientProvider>
        ),
      },
    );
    return { ...hook, qc, vazias };
  };
  const CLIENT: UseEntityListOptions<Pessoa, PessoasResponse> = { ...SERVER, mode: 'client' };

  test.each([['servidor', SERVER], ['cliente', CLIENT]])(
    'modo %s: mostra a última página, troca a entrada do histórico e mantém os filtros', async (_modo, options) => {
      servir(() => pessoas(45));
      const { result, vazias } = montar(options, '/pessoas?status=Ativo&page=9');
      await waitFor(() => expect(result.current.list.rows.map((p) => p.id)).toEqual(['p41', 'p42', 'p43', 'p44', 'p45']));
      expect(result.current.location.search).toBe('?status=Ativo&page=3');
      expect(result.current.list.page).toBe(3);
      expect(vazias).toEqual([]); // nem de passagem
      act(() => result.current.navigate(-1));
      expect(result.current.location.pathname).toBe('/inicio');
    });

  test.each([['servidor', SERVER], ['cliente', CLIENT]])('modo %s: sem nenhuma linha, vai para a página 1', async (_modo, options) => {
    servir(() => []);
    const { result } = montar(options, '/pessoas?page=2');
    await waitFor(() => expect(result.current.location.search).toBe(''));
    await waitFor(() => expect(result.current.list.isLoading).toBe(false));
    expect(result.current.list.rows).toEqual([]);
  });

  test('a lista encolhe na última página: mostra a nova última', async () => {
    let total = 21;
    servir(() => pessoas(total));
    const { result, qc } = montar(SERVER, '/pessoas?page=2');
    await waitFor(() => expect(result.current.list.rows).toHaveLength(1));
    total = 20;
    await act(() => qc.invalidateQueries());
    await waitFor(() => expect(result.current.list.rows).toHaveLength(20));
    expect(result.current.location.search).toBe('');
  });

  test('um total velho do cache não troca a página: espera o novo', async () => {
    let total = 20;
    servir(() => pessoas(total));
    const { result, qc } = montar(SERVER, '/pessoas');
    qc.setQueryData(['entity-list', '/pessoas', { nome: '', status: '' }, 2], { status: 'ok', pessoas: [], total: 20 });
    await waitFor(() => expect(result.current.list.rows).toHaveLength(20));
    total = 21;
    act(() => result.current.list.setPage(2));
    await waitFor(() => expect(result.current.list.rows.map((p) => p.id)).toEqual(['p21']));
    expect(result.current.location.search).toBe('?page=2');
  });

  test('resposta sem total não troca a página', async () => {
    servir(() => pessoas(25), false);
    const { result } = montar(SERVER, '/pessoas?page=2');
    await waitFor(() => expect(result.current.list.rows).toHaveLength(5));
    expect(result.current.location.search).toBe('?page=2');
  });

  test('modo cliente: enquanto `matches` não sabe decidir, a página fica', async () => {
    servir(() => pessoas(45));
    const { result, rerender } = montar({ ...CLIENT, matches: () => undefined }, '/pessoas?page=2');
    await waitFor(() => expect(result.current.list.isLoading).toBe(false));
    expect(result.current.list.rows).toEqual([]);
    expect(result.current.location.search).toBe('?page=2');
    rerender({ ...CLIENT, matches: () => true });
    expect(result.current.list.rows[0].id).toBe('p21');
    expect(result.current.location.search).toBe('?page=2');
  });
});
