import { QueryClient, QueryClientProvider, focusManager } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { useAuth } from '../features/auth/useAuth';
import { OfficeProvider } from '../contexts/OfficeContext';
import { ToastProvider } from '../ui/Toast';
import { apiFetch } from '../lib/api';

vi.mock('../features/auth/useAuth');
vi.mock('../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api')>()),
  apiFetch: vi.fn(),
}));

type FakeOffice = { escritorio_id: string; nome_fantasia: string; razao_social?: string; logo_url?: string | null; updated_at?: string | null };
type FakeVinculo = { escritorio_id: string; role: 'advogado' | 'assistente' };

const ESC_1: FakeOffice = { escritorio_id: 'esc-1', nome_fantasia: 'Escritório Principal' };

let backend: { offices: FakeOffice[]; vinculos: FakeVinculo[]; pendentes: number };
/** Um por teste: a árvore renderizada de novo continua com o mesmo cache. */
let queryClient: QueryClient;

const CONTAGEM = '/publicacoes?limit=0';

const fakeBackend = async (path: string) => {
  if (path === '/vinculos/me') {
    return {
      status: 'listado',
      vinculos: backend.vinculos.map((v, i) => ({
        vinculo_id: `v${i}`, user_id: 'u1', created_at: `2024-01-0${i + 1}`, ...v,
      })),
    };
  }
  if (path === CONTAGEM) return { status: 'listado', publicacoes: [], total: backend.pendentes };
  const id = decodeURIComponent(path.replace('/escritorios/', ''));
  const office = backend.offices.find((o) => o.escritorio_id === id);
  return { status: 'ok', escritorio: { razao_social: 'X', cnpj: '', ...office } };
};

const authWith = (user: { user_id: string; nome: string; role: string } | null) =>
  ({ user, isAuthenticated: !!user, loading: false, logoutError: null, login: vi.fn(), logout: vi.fn() }) as any;

const tree = (url = '/') => (
  <MemoryRouter initialEntries={[url]}>
    <QueryClientProvider client={queryClient}><ToastProvider><OfficeProvider>
      <Sidebar>
        <p>conteúdo</p>
      </Sidebar>
    </OfficeProvider></ToastProvider></QueryClientProvider>
  </MemoryRouter>
);

describe('Sidebar', () => {
  beforeEach(() => {
    backend = { offices: [ESC_1], vinculos: [{ escritorio_id: 'esc-1', role: 'advogado' }], pendentes: 0 };
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    vi.mocked(apiFetch).mockImplementation(fakeBackend as any);
  });

  test('renderiza deslogado → logado → deslogado sem erro de ordem de hooks', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      vi.mocked(useAuth).mockReturnValue(authWith(null));
      const { rerender } = render(tree());
      expect(screen.queryByRole('navigation')).not.toBeInTheDocument();

      vi.mocked(useAuth).mockReturnValue(authWith({ user_id: 'u1', nome: 'Ana', role: 'user' }));
      rerender(tree());
      expect(await screen.findByRole('link', { name: 'Partes' })).toBeInTheDocument();

      vi.mocked(useAuth).mockReturnValue(authWith(null));
      rerender(tree());
      expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
      expect(screen.getByText('conteúdo')).toBeInTheDocument();

      const hookErrors = consoleError.mock.calls.filter((args) =>
        args.some((a) => typeof a === 'string' && /order of Hooks|Rendered (more|fewer) hooks/i.test(a)),
      );
      expect(hookErrors).toEqual([]);
    } finally {
      consoleError.mockRestore();
    }
  });

  test('link Escritórios aparece só para admin', async () => {
    vi.mocked(useAuth).mockReturnValue(authWith({ user_id: 'u1', nome: 'Ana', role: 'admin' }));
    const { unmount } = render(tree());
    expect(await screen.findByRole('link', { name: 'Escritórios' })).toHaveAttribute('href', '/admin/escritorios?escritorio_id=esc-1');
    unmount();

    vi.mocked(useAuth).mockReturnValue(authWith({ user_id: 'u2', nome: 'Bia', role: 'advogado' }));
    render(tree());
    expect(await screen.findByRole('link', { name: 'Partes' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Escritórios' })).not.toBeInTheDocument();
  });

  test('não tem link "Relatórios": Processos gera os relatórios', async () => {
    vi.mocked(useAuth).mockReturnValue(authWith({ user_id: 'u1', nome: 'Ana', role: 'advogado' }));
    render(tree());
    expect(await screen.findByRole('link', { name: 'Processos' })).toHaveAttribute('href', '/processos?escritorio_id=esc-1');
    expect(screen.queryByRole('link', { name: 'Relatórios' })).not.toBeInTheDocument();
  });

  describe('link ativo', () => {
    const activeLinks = () =>
      screen.getAllByRole('link').filter((l) => l.getAttribute('aria-current') === 'page');

    test('em /clientes só "Partes" é a página atual', async () => {
      vi.mocked(useAuth).mockReturnValue(authWith({ user_id: 'u1', nome: 'Ana', role: 'advogado' }));
      render(tree('/clientes'));
      const partes = await screen.findByRole('link', { name: 'Partes' });
      expect(partes).toHaveAttribute('aria-current', 'page');
      expect(activeLinks()).toEqual([partes]);
    });

    test('em /processos/123 "Processos" continua ativo', async () => {
      vi.mocked(useAuth).mockReturnValue(authWith({ user_id: 'u1', nome: 'Ana', role: 'advogado' }));
      render(tree('/processos/123'));
      const processos = await screen.findByRole('link', { name: 'Processos' });
      expect(activeLinks()).toEqual([processos]);
    });

    test('em /dashboard só "Dashboard" é ativo', async () => {
      vi.mocked(useAuth).mockReturnValue(authWith({ user_id: 'u1', nome: 'Ana', role: 'advogado' }));
      render(tree('/dashboard'));
      const dashboard = await screen.findByRole('link', { name: 'Dashboard' });
      expect(activeLinks()).toEqual([dashboard]);
    });

    test('admin em /admin/auditoria vê "Auditoria" ativo', async () => {
      vi.mocked(useAuth).mockReturnValue(authWith({ user_id: 'u1', nome: 'Ana', role: 'admin' }));
      render(tree('/admin/auditoria'));
      const auditoria = await screen.findByRole('link', { name: 'Auditoria' });
      expect(activeLinks()).toEqual([auditoria]);
    });

    test('link ativo tem as mesmas classes de token do hover, sem hover', async () => {
      vi.mocked(useAuth).mockReturnValue(authWith({ user_id: 'u1', nome: 'Ana', role: 'advogado' }));
      render(tree('/clientes'));
      const partes = await screen.findByRole('link', { name: 'Partes' });
      expect(partes).toHaveClass('bg-primary/5', 'text-primary');
      const processos = screen.getByRole('link', { name: 'Processos' });
      expect(processos).not.toHaveClass('bg-primary/5');
      expect(processos).toHaveClass('hover:bg-primary/5', 'hover:text-primary');
    });

    test('foco de teclado tem anel visível', async () => {
      vi.mocked(useAuth).mockReturnValue(authWith({ user_id: 'u1', nome: 'Ana', role: 'advogado' }));
      render(tree('/clientes'));
      const partes = await screen.findByRole('link', { name: 'Partes' });
      expect(partes).toHaveClass('focus-visible:ring-2');
    });
  });

  test('cada link tem ícone decorativo e mantém o nome acessível', async () => {
    vi.mocked(useAuth).mockReturnValue(authWith({ user_id: 'u1', nome: 'Ana', role: 'admin' }));
    render(tree('/dashboard'));
    const nomes = [
      'Dashboard', 'Publicações', 'Processos', 'Partes',
      'Escritórios', 'Auditoria', 'Usuários',
    ];
    await screen.findByRole('link', { name: 'Dashboard' });
    for (const nome of nomes) {
      const link = screen.getByRole('link', { name: nome });
      const svg = link.querySelector('svg');
      expect(svg).not.toBeNull();
      expect(svg).toHaveAttribute('aria-hidden', 'true');
    }
    expect(screen.getAllByRole('link')).toHaveLength(nomes.length);
  });

  describe('contagem de publicações pendentes', () => {
    const contagens = () => vi.mocked(apiFetch).mock.calls.filter(([path]) => path === CONTAGEM).length;
    const contagemResponde = (resposta: () => Promise<unknown>) =>
      vi.mocked(apiFetch).mockImplementation(((path: string) => (path === CONTAGEM ? resposta() : fakeBackend(path))) as any);

    beforeEach(() => {
      vi.mocked(apiFetch).mockClear();
      vi.mocked(useAuth).mockReturnValue(authWith({ user_id: 'u1', nome: 'Ana', role: 'advogado' }));
    });
    afterEach(() => { vi.useRealTimers(); focusManager.setFocused(undefined); });

    test('aparece ao lado do item, e o nome dele diz o que o número é', async () => {
      backend.pendentes = 3;
      render(tree('/clientes'));

      const item = await screen.findByRole('link', { name: 'Publicações 3 pendentes' });
      expect(item).toHaveAttribute('href', '/publicacoes?escritorio_id=esc-1');
      expect(screen.getByText('3')).toBeInTheDocument();
    });

    test('com uma só, o nome fica no singular', async () => {
      backend.pendentes = 1;
      render(tree());

      expect(await screen.findByRole('link', { name: 'Publicações 1 pendente' })).toBeInTheDocument();
    });

    test('em zero não aparece', async () => {
      render(tree());
      await waitFor(() => expect(contagens()).toBe(1));
      await act(async () => {});

      expect(screen.getByRole('link', { name: 'Publicações' })).toHaveTextContent(/^Publicações$/);
    });

    test('se não carrega, o item funciona sem número', async () => {
      contagemResponde(async () => { throw new Error('500'); });
      render(tree());
      await waitFor(() => expect(contagens()).toBe(1));
      await act(async () => {});

      const item = screen.getByRole('link', { name: 'Publicações' });
      expect(item).toHaveTextContent(/^Publicações$/);
      expect(item).toHaveAttribute('href', '/publicacoes?escritorio_id=esc-1');
    });

    test('se a atualização falha, o número antigo some', async () => {
      backend.pendentes = 3;
      render(tree());
      await screen.findByRole('link', { name: 'Publicações 3 pendentes' });
      contagemResponde(async () => { throw new Error('500'); });
      await act(() => queryClient.invalidateQueries());

      expect(await screen.findByRole('link', { name: 'Publicações' })).toBeInTheDocument();
    });

    test('sem Vínculo não é pedida', async () => {
      backend.vinculos = [];
      render(tree());
      await screen.findByText('Sem vínculo');

      expect(contagens()).toBe(0);
    });

    test('é pedida de novo quando a janela volta ao foco depois de 5 minutos, e só então', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const voltarAoFoco = () => act(async () => { focusManager.setFocused(false); focusManager.setFocused(true); });
      backend.pendentes = 3;
      render(tree());
      await screen.findByRole('link', { name: 'Publicações 3 pendentes' });

      await act(() => vi.advanceTimersByTimeAsync(4 * 60_000));
      await voltarAoFoco();
      expect(contagens()).toBe(1);

      backend.pendentes = 4;
      await act(() => vi.advanceTimersByTimeAsync(2 * 60_000));
      expect(contagens()).toBe(1); // sem consultas periódicas
      await voltarAoFoco();
      expect(await screen.findByRole('link', { name: 'Publicações 4 pendentes' })).toBeInTheDocument();
      expect(contagens()).toBe(2);
    });
  });

  describe('cartão do Escritório', () => {
    const advogada = () =>
      vi.mocked(useAuth).mockReturnValue(authWith({ user_id: 'u1', nome: 'Ana', role: 'advogado' }));

    test('Escritório com logo mostra a imagem com sufixo de versão', async () => {
      backend.offices = [{ ...ESC_1, logo_url: '/escritorios/esc-1/logo', updated_at: '2024-05-01T10:00:00' }];
      advogada();
      render(tree());
      const img = await screen.findByRole('img', { name: /Escritório Principal/ });
      expect(img).toHaveAttribute('src', '/escritorios/esc-1/logo?v=2024-05-01T10%3A00%3A00');
    });

    test('Escritório sem logo mostra a balança no lugar da imagem', async () => {
      advogada();
      render(tree());
      expect(await screen.findByRole('img', { name: 'Escritório Principal sem logo' })).toBeInTheDocument();
      expect(screen.queryByRole('img', { name: /^Logo de/ })).not.toBeInTheDocument();
    });

    test('logo que falha ao carregar dá lugar à balança', async () => {
      backend.offices = [{ ...ESC_1, logo_url: '/escritorios/esc-1/logo', updated_at: '2024-05-01' }];
      advogada();
      render(tree());
      fireEvent.error(await screen.findByRole('img', { name: /^Logo de/ }));
      expect(screen.getByRole('img', { name: 'Escritório Principal sem logo' })).toBeInTheDocument();
      expect(screen.queryByRole('img', { name: /^Logo de/ })).not.toBeInTheDocument();
    });

    test('trocar de Escritório no seletor troca o logo', async () => {
      backend.offices = [
        { ...ESC_1, logo_url: '/escritorios/esc-1/logo', updated_at: '2024-05-01' },
        { escritorio_id: 'esc-2', nome_fantasia: 'Filial Sul', logo_url: null },
        { escritorio_id: 'esc-3', nome_fantasia: 'Filial Norte', logo_url: '/escritorios/esc-3/logo', updated_at: '2024-06-01' },
      ];
      backend.vinculos = [
        { escritorio_id: 'esc-1', role: 'advogado' },
        { escritorio_id: 'esc-2', role: 'advogado' },
        { escritorio_id: 'esc-3', role: 'advogado' },
      ];
      advogada();
      render(tree());
      const seletor = await screen.findByRole('combobox', { name: 'Selecionar escritório' });
      expect(await screen.findByRole('img', { name: 'Logo de Escritório Principal' })).toBeInTheDocument();

      fireEvent.change(seletor, { target: { value: 'esc-2' } });
      expect(await screen.findByRole('img', { name: 'Filial Sul sem logo' })).toBeInTheDocument();

      fireEvent.change(seletor, { target: { value: 'esc-3' } });
      expect(await screen.findByRole('img', { name: 'Logo de Filial Norte' })).toHaveAttribute(
        'src', '/escritorios/esc-3/logo?v=2024-06-01',
      );
    });

    test('se os dados do Escritório ativo não carregam, o seletor não mostra outro no lugar', async () => {
      backend.offices = [ESC_1, { escritorio_id: 'esc-2', nome_fantasia: 'Filial Sul' }];
      backend.vinculos = [{ escritorio_id: 'esc-1', role: 'advogado' }, { escritorio_id: 'esc-2', role: 'assistente' }];
      vi.mocked(apiFetch).mockImplementation((async (path: string) => {
        if (path === '/escritorios/esc-2') throw new Error('500');
        return fakeBackend(path);
      }) as any);
      advogada();
      render(tree('/clientes?escritorio_id=esc-2'));
      const seletor = await screen.findByRole('combobox', { name: 'Selecionar escritório' });
      expect(seletor).toHaveValue('');
      expect(screen.getByText('Assistente')).toBeInTheDocument();

      fireEvent.change(seletor, { target: { value: 'esc-1' } });
      expect(seletor).toHaveValue('esc-1');
      expect(screen.getByText('Advogado')).toBeInTheDocument();
    });

    test('Escritório sem nome fantasia usa a razão social no cartão e no seletor', async () => {
      backend.offices = [{ escritorio_id: 'esc-1', nome_fantasia: '', razao_social: 'Silva & Souza Ltda' }];
      advogada();
      render(tree());
      expect(await screen.findByRole('img', { name: 'Silva & Souza Ltda sem logo' })).toBeInTheDocument();
      expect(screen.getByRole('option', { name: 'Silva & Souza Ltda' })).toHaveValue('esc-1');
    });

    test('advogado vê "Advogado" e nenhum "Role"', async () => {
      advogada();
      render(tree());
      expect(await screen.findByText('Advogado')).toBeInTheDocument();
      expect(screen.queryByText(/Role/)).not.toBeInTheDocument();
      expect(screen.queryByText('Admin')).not.toBeInTheDocument();
    });

    test('assistente vê "Assistente"', async () => {
      backend.vinculos = [{ escritorio_id: 'esc-1', role: 'assistente' }];
      advogada();
      render(tree());
      expect(await screen.findByText('Assistente')).toBeInTheDocument();
    });

    test('admin global vê o papel do Vínculo e "Admin"', async () => {
      vi.mocked(useAuth).mockReturnValue(authWith({ user_id: 'u1', nome: 'Ana', role: 'admin' }));
      render(tree());
      expect(await screen.findByText('Advogado')).toBeInTheDocument();
      expect(screen.getByText('Admin')).toBeInTheDocument();
    });

    test('admin sem Vínculo vê "Sem vínculo" e "Admin"', async () => {
      backend.vinculos = [];
      vi.mocked(useAuth).mockReturnValue(authWith({ user_id: 'u1', nome: 'Ana', role: 'admin' }));
      render(tree());
      expect(await screen.findByText('Sem vínculo')).toBeInTheDocument();
      expect(screen.getByText('Admin')).toBeInTheDocument();
      expect(screen.queryByText(/Role/)).not.toBeInTheDocument();
    });

    test('enquanto carrega mostra "Judis" e a mensagem de carregamento', async () => {
      vi.mocked(apiFetch).mockImplementation(() => new Promise(() => {}));
      advogada();
      render(tree());
      expect(screen.getByText('Judis')).toBeInTheDocument();
      expect(screen.getByText('Carregando escritórios...')).toBeInTheDocument();
    });
  });
});
