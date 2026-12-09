import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi, beforeEach, afterEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ProcessoDetalhe } from './ProcessoDetalhe';
import { ToastProvider } from './ui/Toast';
import { ConfirmProvider } from './ui/useConfirm';
import { useAuth } from '../hooks/useAuth';

vi.mock('../hooks/useAuth', () => ({ useAuth: vi.fn() }));
import { useAuth as _useAuth } from '../hooks/useAuth';
const mockUseAuth = vi.mocked(_useAuth);

const okJson = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });

const MOCK_MOVS = [
  { movimento_id: 'm1', processo_id: 'p1', data_movimento: '2026-10-01', tipo: 'Petição',
    descricao: 'Moção inicial', status_anterior: 'Cadastrado', status_novo: 'Em Andamento',
    created_at: '2026-10-01T10:00:00-03:00' },
  { movimento_id: 'm2', processo_id: 'p1', data_movimento: '2026-11-05', tipo: 'Audiência',
    descricao: 'Instrução', status_anterior: 'Em Andamento', status_novo: 'Concluido',
    created_at: '2026-11-05T14:00:00-03:00' },
];

const renderWithRole = (role: string, ui: React.ReactElement) => {
  mockUseAuth.mockReturnValue({
    user: { user_id: 'u', nome: 'Test', role }, isAuthenticated: true, loading: false,
    login: async () => true, logout: async () => {},
  } as any);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><ToastProvider><ConfirmProvider><MemoryRouter initialEntries={['/processos/p1']}>{ui}</MemoryRouter></ConfirmProvider></ToastProvider></QueryClientProvider>);
};

const notifications = () => screen.getByRole('region', { name: /Notificações/ });

describe('ProcessoDetalhe — timeline + RBAC', () => {
  beforeEach(() => {
    global.fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith('/movimentos') && url.includes('processo_id=')) {
        return Promise.resolve(okJson({ status: 'listado', movimentos: MOCK_MOVS }));
      }
      if (url.startsWith('/movimentos') && init?.method === 'POST') {
        return Promise.resolve(okJson({ status: 'criado', movimento: { movimento_id: 'm3', processo_id: 'p1',
          data_movimento: '2026-11-10', tipo: 'Petição', descricao: 'Envio de docs', status_anterior: 'Concluido',
          status_novo: 'Concluido', created_at: '2026-11-10T11:00:00-03:00' } }, 201));
      }
      if (url.startsWith('/processos/') && init?.method === 'DELETE') {
        return Promise.resolve(okJson({ status: 'deletado', processo: { id: 'p1' } }));
      }
      return Promise.resolve(okJson({ status: 'error' }, 404));
    }) as any;
  });
  afterEach(() => {
    vi.clearAllMocks();
  });

  test('renders detalhes + timeline ordenada (m1 antes de m2)', async () => {
    renderWithRole('advogado',
      <ProcessoDetalhe id="p1" numeroProcesso="0001234-56.2026.8.06.0001"
                       idArea="Trabalhista" idRito="Ordinario"
                       status="Em Andamento" valorCausa={15000.5} />);
    expect(screen.getByRole('heading', { name: /processo/i })).toBeInTheDocument();
    const timeline = await screen.findByRole('list', { name: /linha do tempo/i });
    const items = within(timeline).getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('Petição');
    expect(items[1]).toHaveTextContent('Audiência');
  });

  test('badge status reflete status atual (Em Andamento)', () => {
    renderWithRole('advogado',
      <ProcessoDetalhe id="p1" status="Em Andamento" numeroProcesso="0001234-56.2026.8.06.0001"
                       idArea="Trabalhista" idRito="Ordinario" valorCausa={1000} />);
    expect(screen.getByLabelText('status')).toHaveTextContent(/em andamento/i);
    expect(screen.getAllByTestId('status-badge').length).toBeGreaterThanOrEqual(1);
  });

  test('registrar movimento: POST ao clicar no submit', async () => {
    renderWithRole('advogado',
      <ProcessoDetalhe id="p1" status="Em Andamento" numeroProcesso="0001234-56.2026.8.06.0001"
                       idArea="Trabalhista" idRito="Ordinario" valorCausa={1000} />);
    fireEvent.click(screen.getByRole('button', { name: /registrar movimento/i }));
    const form = await screen.findByLabelText(/registrar movimento/i);
    fireEvent.change(within(form).getByLabelText(/tipo/i), { target: { value: 'Petição' } });
    fireEvent.change(within(form).getByLabelText(/descrição|descricao/i), { target: { value: 'Envio de docs' } });
    fireEvent.click(within(form).getByRole('button', { name: /registrar|salvar/i }));
    await waitFor(() => expect((global.fetch as any).mock.calls.some((c: any[]) =>
      String(c[0]) === '/movimentos' && c[1]?.method === 'POST')).toBe(true));
  });

  test('assistente não vê botão excluir nem arquivar administrativamente', async () => {
    renderWithRole('assistente',
      <ProcessoDetalhe id="p1" status="Em Andamento" numeroProcesso="0001234-56.2026.8.06.0001"
                       idArea="Trabalhista" idRito="Ordinario" valorCausa={1000} />);
    await screen.findByRole('list', { name: /linha do tempo/i });
    expect(screen.queryByRole('button', { name: /excluir/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /arquivar/i })).not.toBeInTheDocument();
  });

  test('admin vê botões excluir + gestão de usuários', async () => {
    renderWithRole('admin',
      <ProcessoDetalhe id="p1" status="Em Andamento" numeroProcesso="0001234-56.2026.8.06.0001"
                       idArea="Trabalhista" idRito="Ordinario" valorCausa={1000} />);
    await screen.findByRole('list', { name: /linha do tempo/i });
    expect(screen.getByRole('button', { name: /excluir/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /gerenciar usuários|gerenciar usuarios/i })).toBeInTheDocument();
  });

  test('advogado não vê gerenciar usuários', async () => {
    renderWithRole('advogado',
      <ProcessoDetalhe id="p1" status="Em Andamento" numeroProcesso="0001234-56.2026.8.06.0001"
                       idArea="Trabalhista" idRito="Ordinario" valorCausa={1000} />);
    await screen.findByRole('list', { name: /linha do tempo/i });
    expect(screen.queryByRole('link', { name: /gerenciar usuários|gerenciar usuarios/i })).not.toBeInTheDocument();
  });
});

describe('ProcessoDetalhe — ações F6', () => {
  beforeEach(() => {
    global.fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === '/processos/p1' && init?.method === 'PUT') {
        const body = JSON.parse(String(init?.body ?? '{}'));
        if (body.status === 'Arquivado' && body.__force409) {
          return Promise.resolve(okJson({ detail: 'transicao invalida: Em Andamento -> Arquivado' }, 409));
        }
        return Promise.resolve(okJson({ status: 'atualizado', processo: { ...body, id: 'p1' } }));
      }
      if (url.startsWith('/movimentos') && url.includes('processo_id=')) {
        return Promise.resolve(okJson({ status: 'listado', movimentos: MOCK_MOVS }));
      }
      if (url.startsWith('/processos/') && init?.method === 'DELETE') {
        return Promise.resolve(okJson({ status: 'deletado', processo: { id: 'p1' } }));
      }
      return Promise.resolve(okJson({ status: 'error' }, 404));
    }) as any;
  });
  afterEach(() => {
    vi.clearAllMocks();
  });

  const baseProps = { id: 'p1', numeroProcesso: '0001234-56.2026.8.06.0001',
    idArea: 'Trabalhista' as const, idRito: 'Ordinario' as const, status: 'Em Andamento' as const,
    valorCausa: 15000.5, idCliente: 'c1', idReclamado: 'r1', dataAutua: '2026-01-10', observacao: 'obs' };

  test('editar: abre formulário, PUT com body certo', async () => {
    renderWithRole('advogado', <ProcessoDetalhe {...baseProps} />);
    await screen.findByRole('list', { name: /linha do tempo/i });
    fireEvent.click(screen.getByRole('button', { name: /^editar$/i }));
    const form = await screen.findByLabelText(/editar processo/i);
    fireEvent.change(within(form).getByLabelText(/numero_processo/i), { target: { value: '0009999-88.2026.8.06.0001' } });
    fireEvent.change(within(form).getByLabelText(/valor_causa/i), { target: { value: '2000' } });
    fireEvent.click(within(form).getByRole('button', { name: /salvar/i }));
    await waitFor(() => {
      const call = (global.fetch as any).mock.calls.find((c: any[]) => String(c[0]) === '/processos/p1' && c[1]?.method === 'PUT');
      expect(call).toBeTruthy();
      const body = JSON.parse(call[1].body);
      expect(body.numero_processo).toBe('0009999-88.2026.8.06.0001');
      expect(body.id_area).toBe('Trabalhista');
      expect(body.id_rito).toBe('Ordinario');
      expect(body.status).toBe('Em Andamento');
      expect(body.id_cliente).toBe('c1');
      expect(body.id_reclamado).toBe('r1');
      expect(Number(body.valor_causa)).toBe(2000);
    });
  });

  test('arquivar: PUT com status Arquivado', async () => {
    renderWithRole('advogado', <ProcessoDetalhe {...baseProps} />);
    await screen.findByRole('list', { name: /linha do tempo/i });
    fireEvent.click(screen.getByRole('button', { name: /arquivar/i }));
    await waitFor(() => {
      const call = (global.fetch as any).mock.calls.find((c: any[]) => String(c[0]) === '/processos/p1' && c[1]?.method === 'PUT');
      expect(call).toBeTruthy();
      expect(JSON.parse(call[1].body).status).toBe('Arquivado');
    });
    expect(await within(notifications()).findByText('Processo arquivado.')).toBeInTheDocument();
  });

  test('advogado vê botão excluir (não só admin)', async () => {
    renderWithRole('advogado', <ProcessoDetalhe {...baseProps} />);
    await screen.findByRole('list', { name: /linha do tempo/i });
    expect(screen.getByRole('button', { name: /excluir/i })).toBeInTheDocument();
  });

  const deleteCalls = () =>
    (global.fetch as any).mock.calls.filter((c: any[]) => c[1]?.method === 'DELETE');

  test('excluir pede confirmação; Cancelar não exclui', async () => {
    renderWithRole('advogado', <ProcessoDetalhe {...baseProps} />);
    await screen.findByRole('list', { name: /linha do tempo/i });
    fireEvent.click(screen.getByRole('button', { name: /excluir processo/i }));
    const confirmacao = await screen.findByRole('alertdialog', { name: /excluir processo/i });
    fireEvent.click(within(confirmacao).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(deleteCalls()).toHaveLength(0);
  });

  test('excluir confirmado envia DELETE do processo', async () => {
    renderWithRole('advogado', <ProcessoDetalhe {...baseProps} />);
    await screen.findByRole('list', { name: /linha do tempo/i });
    fireEvent.click(screen.getByRole('button', { name: /excluir processo/i }));
    const confirmacao = await screen.findByRole('alertdialog', { name: /excluir processo/i });
    fireEvent.click(within(confirmacao).getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(deleteCalls()).toHaveLength(1));
    expect(String(deleteCalls()[0][0])).toBe('/processos/p1');
  });

  test('assistente não vê valor_causa', async () => {
    renderWithRole('assistente', <ProcessoDetalhe {...baseProps} />);
    await screen.findByRole('list', { name: /linha do tempo/i });
    expect(screen.queryByLabelText('valor_causa')).not.toBeInTheDocument();
    expect(screen.queryByText(/15\.000/)).not.toBeInTheDocument();
  });

  test('erro 409 no arquivar → aviso de erro', async () => {
    global.fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === '/processos/p1' && init?.method === 'PUT') {
        return Promise.resolve(okJson({ detail: 'transicao invalida' }, 409));
      }
      if (url.startsWith('/movimentos')) return Promise.resolve(okJson({ status: 'listado', movimentos: [] }));
      return Promise.resolve(okJson({}, 404));
    }) as any;
    renderWithRole('advogado', <ProcessoDetalhe {...baseProps} />);
    await screen.findByRole('list', { name: /linha do tempo/i });
    fireEvent.click(screen.getByRole('button', { name: /arquivar/i }));
    expect(await within(notifications()).findByText('transicao invalida')).toBeInTheDocument();
  });
});
