import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import App from '../../App';
import { RelatoriosPage } from './RelatoriosPage';
import { ToastProvider } from '../../ui/Toast';
import { useAuth } from '../auth/useAuth';
import { queryClient as appQueryClient } from '../../lib/queryClient';

vi.mock('../auth/useAuth', () => ({
  AuthProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useAuth: vi.fn(),
}));

const okJson = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });

const PROCESSOS = [
  { processo_id: 'p1', numero_processo: '0001234-56.2026.8.06.0001', id_area: 'Trabalhista', id_rito: 'Ordinario', status: 'Em Andamento', data_autuacao: '2026-01-10', valor_causa: '15000.50' },
];
const MOVIMENTOS = [{ movimento_id: 'm1', processo_id: 'p1', descricao: 'Andamento inicial', data_movimento: '2026-01-15', tipo: 'andamento' }];

let failPath: string | null = null;

beforeEach(() => {
  failPath = null;
  appQueryClient.clear();
  vi.mocked(useAuth).mockReturnValue({
    user: { user_id: 'u1', nome: 'Dra Ana', role: 'user' },
    isAuthenticated: true, loading: false, logoutError: null,
    login: vi.fn(), logout: vi.fn(),
  } as any);
  global.fetch = vi.fn((input: RequestInfo | URL) => {
    const url = new URL(String(input), 'http://localhost');
    if (url.pathname === failPath) return Promise.resolve(okJson({ detail: 'falha no servidor' }, 500));
    if (url.pathname === '/vinculos/me') {
      return Promise.resolve(okJson({ status: 'listado', vinculos: [{ vinculo_id: 'v1', user_id: 'u1', escritorio_id: 'esc-1', role: 'advogado' }] }));
    }
    if (url.pathname.startsWith('/escritorios/')) {
      return Promise.resolve(okJson({ status: 'consultado', escritorio: { escritorio_id: 'esc-1', razao_social: 'X', nome_fantasia: 'Escritório Principal', cnpj: '' } }));
    }
    if (url.pathname === '/processos') return Promise.resolve(okJson({ status: 'listado', processos: PROCESSOS }));
    if (url.pathname === '/movimentos') return Promise.resolve(okJson({ status: 'listado', movimentos: MOVIMENTOS }));
    if (url.pathname === '/clientes') return Promise.resolve(okJson({ status: 'listado', clientes: [] }));
    if (url.pathname === '/reclamados') return Promise.resolve(okJson({ status: 'listado', reclamados: [] }));
    return Promise.resolve(okJson({ status: 'listado' }));
  }) as any;
  URL.createObjectURL = vi.fn(() => 'blob:mock');
  URL.revokeObjectURL = vi.fn();
});

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <MemoryRouter>
          <RelatoriosPage />
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

const notices = () => within(screen.getByRole('region', { name: /Notificações/ }));

describe('Relatórios', () => {
  test('advogado abre Relatórios pelo link da barra lateral', async () => {
    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <App />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole('link', { name: 'Relatórios' }));
    expect(await screen.findByRole('heading', { name: 'Relatórios' })).toBeInTheDocument();
    expect(screen.getByLabelText('Entidade')).toBeInTheDocument();
  });

  test('mostra os controles de entidade, período e o botão Gerar Relatório', () => {
    renderPage();
    expect(screen.getByLabelText('Entidade')).toBeInTheDocument();
    expect(screen.getByLabelText('Data inicial')).toBeInTheDocument();
    expect(screen.getByLabelText('Data final')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Gerar Relatório' })).toBeInTheDocument();
  });

  test('avisa por toast quando o relatório CSV é gerado', async () => {
    renderPage();
    const btn = await screen.findByRole('button', { name: 'Gerar Relatório' });
    await waitFor(() => expect(btn).not.toBeDisabled());
    fireEvent.click(btn);
    await waitFor(() => expect(URL.createObjectURL).toHaveBeenCalled());
    expect(await notices().findByText('Relatório gerado.')).toBeInTheDocument();
  });

  test('avisa por toast quando os dados não carregam', async () => {
    failPath = '/processos';
    renderPage();
    expect(await notices().findByText(/Erro ao carregar dados/)).toBeInTheDocument();
  });

  test('Movimentações busca os movimentos do escritório', async () => {
    renderPage();
    fireEvent.change(screen.getByLabelText('Entidade'), { target: { value: 'movimentacoes' } });
    const btn = screen.getByRole('button', { name: 'Gerar Relatório' });
    await waitFor(() => expect(btn).not.toBeDisabled());
    const paths = vi.mocked(global.fetch).mock.calls.map(([u]) => new URL(String(u), 'http://localhost').pathname);
    expect(paths).toContain('/movimentos');
  });
});
