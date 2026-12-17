import { fireEvent, render, screen } from '@testing-library/react';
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

let backend: { offices: FakeOffice[]; vinculos: FakeVinculo[] };

const fakeBackend = async (path: string) => {
  if (path === '/vinculos/me') {
    return {
      status: 'listado',
      vinculos: backend.vinculos.map((v, i) => ({
        vinculo_id: `v${i}`, user_id: 'u1', created_at: `2024-01-0${i + 1}`, ...v,
      })),
    };
  }
  const id = decodeURIComponent(path.replace('/escritorios/', ''));
  const office = backend.offices.find((o) => o.escritorio_id === id);
  return { status: 'ok', escritorio: { razao_social: 'X', cnpj: '', ...office } };
};

const authWith = (user: { user_id: string; nome: string; role: string } | null) =>
  ({ user, isAuthenticated: !!user, loading: false, logoutError: null, login: vi.fn(), logout: vi.fn() }) as any;

const tree = (url = '/') => (
  <MemoryRouter initialEntries={[url]}>
    <ToastProvider><OfficeProvider>
      <Sidebar>
        <p>conteúdo</p>
      </Sidebar>
    </OfficeProvider></ToastProvider>
  </MemoryRouter>
);

describe('Sidebar', () => {
  beforeEach(() => {
    backend = { offices: [ESC_1], vinculos: [{ escritorio_id: 'esc-1', role: 'advogado' }] };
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
    expect(await screen.findByRole('link', { name: 'Escritórios' })).toHaveAttribute('href', '/admin/escritorios?escritorio_id=esc-1');
    unmount();

    vi.mocked(useAuth).mockReturnValue(authWith({ user_id: 'u2', nome: 'Bia', role: 'advogado' }));
    render(tree());
    expect(await screen.findByRole('link', { name: 'Clientes' })).toBeInTheDocument();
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
