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

const tree = () => (
  <MemoryRouter>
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
});
