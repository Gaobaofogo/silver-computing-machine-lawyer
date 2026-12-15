import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { useAuth } from '../features/auth/useAuth';
import { OfficeProvider } from '../contexts/OfficeContext';
import { apiFetch } from '../lib/api';

vi.mock('../features/auth/useAuth');
vi.mock('../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api')>()),
  apiFetch: vi.fn(),
}));

const fakeBackend = async (path: string) => {
  if (path === '/vinculos/me') {
    return { status: 'listado', vinculos: [{ vinculo_id: 'v1', user_id: 'u1', escritorio_id: 'esc-1', role: 'advogado' }] };
  }
  return { status: 'ok', escritorio: { escritorio_id: 'esc-1', razao_social: 'X', nome_fantasia: 'Escritório Principal', cnpj: '' } };
};

const authWith = (user: { user_id: string; nome: string; role: string } | null) =>
  ({ user, isAuthenticated: !!user, loading: false, logoutError: null, login: vi.fn(), logout: vi.fn() }) as any;

const tree = (url = '/') => (
  <MemoryRouter initialEntries={[url]}>
    <OfficeProvider>
      <Sidebar>
        <p>conteúdo</p>
      </Sidebar>
    </OfficeProvider>
  </MemoryRouter>
);

describe('Sidebar', () => {
  beforeEach(() => {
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
      expect(await screen.findByRole('link', { name: 'Clientes' })).toBeInTheDocument();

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
    expect(await screen.findByRole('link', { name: 'Escritórios' })).toHaveAttribute('href', '/admin/escritorios');
    unmount();

    vi.mocked(useAuth).mockReturnValue(authWith({ user_id: 'u2', nome: 'Bia', role: 'advogado' }));
    render(tree());
    expect(await screen.findByRole('link', { name: 'Clientes' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Escritórios' })).not.toBeInTheDocument();
  });

  test('não tem link "Relatórios": Processos gera os relatórios', async () => {
    vi.mocked(useAuth).mockReturnValue(authWith({ user_id: 'u1', nome: 'Ana', role: 'advogado' }));
    render(tree());
    expect(await screen.findByRole('link', { name: 'Processos' })).toHaveAttribute('href', '/processos');
    expect(screen.queryByRole('link', { name: 'Relatórios' })).not.toBeInTheDocument();
  });

  describe('link ativo', () => {
    const activeLinks = () =>
      screen.getAllByRole('link').filter((l) => l.getAttribute('aria-current') === 'page');

    test('em /clientes só "Clientes" é a página atual', async () => {
      vi.mocked(useAuth).mockReturnValue(authWith({ user_id: 'u1', nome: 'Ana', role: 'advogado' }));
      render(tree('/clientes'));
      const clientes = await screen.findByRole('link', { name: 'Clientes' });
      expect(clientes).toHaveAttribute('aria-current', 'page');
      expect(activeLinks()).toEqual([clientes]);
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
      const clientes = await screen.findByRole('link', { name: 'Clientes' });
      expect(clientes).toHaveClass('bg-primary/5', 'text-primary');
      const reclamados = screen.getByRole('link', { name: 'Reclamados' });
      expect(reclamados).not.toHaveClass('bg-primary/5');
      expect(reclamados).toHaveClass('hover:bg-primary/5', 'hover:text-primary');
    });

    test('foco de teclado tem anel visível', async () => {
      vi.mocked(useAuth).mockReturnValue(authWith({ user_id: 'u1', nome: 'Ana', role: 'advogado' }));
      render(tree('/clientes'));
      const clientes = await screen.findByRole('link', { name: 'Clientes' });
      expect(clientes).toHaveClass('focus-visible:ring-2');
    });
  });

  test('cada link tem ícone decorativo e mantém o nome acessível', async () => {
    vi.mocked(useAuth).mockReturnValue(authWith({ user_id: 'u1', nome: 'Ana', role: 'admin' }));
    render(tree('/dashboard'));
    const nomes = [
      'Dashboard', 'Processos', 'Movimentações', 'Clientes', 'Reclamados',
      'Escritórios', 'Auditoria', 'Usuários', 'Vínculos',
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
});
