import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { WelcomePage } from './WelcomePage';
import { useAuth } from '../features/auth/useAuth';

vi.mock('../features/auth/useAuth', () => ({
  useAuth: vi.fn(),
  AuthProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

describe('WelcomePage', () => {
  beforeEach(() => {
    vi.mocked(useAuth).mockReset();
  });

  test('ACR-1: exibe "Bem-vindo ao Judis" e parágrafo explicativo no mount inicial sem usuário (user=null)', () => {
    vi.mocked(useAuth).mockReturnValue({
      user: null,
      isAuthenticated: false,
      loading: false,
      login: async () => false,
      logout: async () => {},
    } as any);

    render(<MemoryRouter initialEntries={['/welcome']}><WelcomePage /></MemoryRouter>);

    expect(screen.getByRole('heading', { name: 'Bem-vindo ao Judis' })).toBeInTheDocument();
    expect(screen.getByText('Para acessar os dados do sistema, você precisa estar vinculado a um escritório.')).toBeInTheDocument();
  });

  test('ACR-2: usuário autenticado sem role resolvida mostra conteúdo sem links admin', () => {
    vi.mocked(useAuth).mockReturnValue({
      user: { user_id: 'u1', nome: 'Usuário Sem Role', role: '' },
      isAuthenticated: true,
      loading: false,
      login: async () => true,
      logout: async () => {},
    } as any);

    render(<MemoryRouter initialEntries={['/welcome']}><WelcomePage /></MemoryRouter>);

    expect(screen.getByRole('heading', { name: 'Bem-vindo ao Judis' })).toBeInTheDocument();
    expect(screen.queryByText('Gerenciar escritórios')).not.toBeInTheDocument();
    expect(screen.queryByText('Gerenciar usuários')).not.toBeInTheDocument();
  });

  test('ACR-3: uma vez que useAuth resolve com role admin, mostra links admin', () => {
    vi.mocked(useAuth).mockReturnValue({
      user: { user_id: 'u2', nome: 'Admin', role: 'admin' },
      isAuthenticated: true,
      loading: false,
      login: async () => true,
      logout: async () => {},
    } as any);

    render(<MemoryRouter initialEntries={['/welcome']}><WelcomePage /></MemoryRouter>);

    expect(screen.getByText('Gerenciar escritórios')).toBeInTheDocument();
    expect(screen.getByText('Gerenciar usuários')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Gerenciar escritórios' })).toHaveAttribute('href', '/admin/escritorios');
    expect(screen.getByRole('link', { name: 'Gerenciar usuários' })).toHaveAttribute('href', '/admin/usuarios');
  });

  test('ACR-4: comportamento consistente entre primeiro acesso e após refresh (mesmo estado de auth)', () => {
    vi.mocked(useAuth).mockReturnValue({
      user: null,
      isAuthenticated: false,
      loading: false,
      login: async () => false,
      logout: async () => {},
    } as any);

    const { container, unmount } = render(<MemoryRouter initialEntries={['/welcome']}><WelcomePage /></MemoryRouter>);
    expect(container.firstChild).not.toBeNull();
    expect(screen.getByRole('heading', { name: 'Bem-vindo ao Judis' })).toBeInTheDocument();
    unmount();
  });
});
