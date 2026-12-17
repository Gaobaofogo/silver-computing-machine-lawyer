import React from 'react';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { vi, beforeEach } from 'vitest';
import { MemoryRouter, Routes, Route, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AdminVinculos } from './AdminVinculos';
import { ToastProvider } from '../../ui/Toast';
import { ConfirmProvider } from '../../ui/useConfirm';
import { useCurrentOffice, type Office } from '../../contexts/OfficeContext';

vi.mock('../../contexts/OfficeContext', () => ({ useCurrentOffice: vi.fn() }));

const ESCRITORIO_A: Office = {
  escritorio_id: 'esc-a', razao_social: 'Escritório A Ltda', nome_fantasia: 'Escritório A', cnpj: '12.345.678/0001-12',
};

const withOffice = (office: Office | null) => vi.mocked(useCurrentOffice).mockReturnValue({
  offices: office ? [office] : [], currentOffice: office, currentVinculo: null, loading: false, error: null,
  switching: false, setCurrentOffice: () => {}, refresh: async () => {},
});

const okJson = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });

const USERS = [
  {
    login: "test.login",
    nome: "Test User",
    role: "advogado",
    ativo: true,
    user_id: "00000000-0000-0000-0000-000000000001",
  },
  {
    login: "outra.pessoa",
    nome: "Outra Pessoa",
    role: "assistente",
    ativo: true,
    user_id: "00000000-0000-0000-0000-000000000002",
  },
];

const VINCULOS = [
  {
    vinculo_id: "v1",
    user_id: "00000000-0000-0000-0000-000000000001",
    escritorio_id: "esc-a",
    role: "advogado",
    created_at: "2023-01-01T00:00:00Z",
  },
  {
    vinculo_id: "v2",
    user_id: "00000000-0000-0000-0000-000000000002",
    escritorio_id: "esc-a",
    role: "assistente",
    created_at: "2023-01-02T12:00:00Z",
  },
];

/** Mostra a URL atual e como se chegou nela (PUSH empilha no histórico, REPLACE troca). */
const Rota = () => {
  const { pathname, search } = useLocation();
  return <output aria-label="rota">{`${useNavigationType()} ${pathname}${search}`}</output>;
};

const renderIt = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
    <ToastProvider>
      <ConfirmProvider>
        <MemoryRouter initialEntries={['/admin/vinculos']}><AdminVinculos /><Rota /></MemoryRouter>
      </ConfirmProvider>
    </ToastProvider>
  </QueryClientProvider>
);

// Abre a lista depois de outra página, com um botão que volta no histórico.
const renderAfterHome = (url: string) => {
  const Back: React.FC = () => {
    const navigate = useNavigate();
    return <button type="button" onClick={() => navigate(-1)}>Voltar</button>;
  };
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <ToastProvider>
        <ConfirmProvider>
          <MemoryRouter initialEntries={['/inicio', url]} initialIndex={1}>
            <Routes>
              <Route path="/inicio" element={<div>inicio-page</div>} />
              <Route path="/admin/vinculos" element={<><AdminVinculos /><Rota /><Back /></>} />
            </Routes>
          </MemoryRouter>
        </ConfirmProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
};

const tabela = () => screen.getByRole('table', { name: 'Vínculos' });
const linhas = () => within(tabela()).getAllByRole('row').slice(1);
const findLinha = async (texto: string) => {
  const cell = await within(await screen.findByRole('table', { name: 'Vínculos' })).findByText(texto);
  return cell.closest('tr') as HTMLElement;
};

const notifications = () => screen.getByRole('region', { name: /Notificações/ });

const submitAssistente = async () => {
  await waitFor(() => expect(screen.getByText('Gestão de Vínculos')).toBeInTheDocument());
  fireEvent.change(screen.getByLabelText(/login do usuário/i), { target: { value: 'test.login' } });
  fireEvent.change(screen.getByLabelText(/^Papel/), { target: { value: 'assistente' } });
  fireEvent.click(screen.getByRole('button', { name: /vincular/i }));
};

const LISTA_URL = '/vinculos/escritorio/esc-a';
const calls = (pred: (url: string, method: string) => boolean) =>
  (global.fetch as any).mock.calls.filter((c: any[]) => pred(String(c[0]), c[1]?.method ?? 'GET'));
const listGets = () => calls((u, m) => u.startsWith('/vinculos/escritorio') && m === 'GET');
const postVinculos = () => calls((u, m) => u === '/vinculos' && m === 'POST');

describe('AdminVinculos', () => {
  let vinculosNoServidor = VINCULOS;

  beforeEach(() => {
    withOffice(ESCRITORIO_A);
    vinculosNoServidor = VINCULOS;
    global.fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      if (url === '/users' && method === 'GET') return Promise.resolve(okJson({ status: "listado", users: USERS }));
      if (url === LISTA_URL && method === 'GET') return Promise.resolve(okJson({ status: "listado", vinculos: vinculosNoServidor }));
      if (url === '/vinculos/v1' && method === 'DELETE') {
        vinculosNoServidor = vinculosNoServidor.filter((v) => v.vinculo_id !== 'v1');
        return Promise.resolve(okJson({ status: 'deletado' }));
      }
      if (url === '/vinculos' && method === 'POST') return Promise.resolve(okJson({ status: 'ok' }, 201));
      return Promise.resolve(okJson({ detail: 'nf' }, 404));
    }) as any;
  });

  test('login vazio mostra erro inline e não envia', async () => {
    renderIt();
    await waitFor(() => expect(screen.getByText('Gestão de Vínculos')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /vincular/i }));
    expect(await screen.findByText('Login do usuário: campo obrigatório.')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Login do usuário' })).toHaveAttribute('aria-invalid', 'true');
    expect(postVinculos()).toHaveLength(0);
  });

  test('não tem campo Escritório: o aviso nomeia o escritório atual', async () => {
    renderIt();
    await screen.findByText('Gestão de Vínculos');
    expect(screen.queryByLabelText(/^Escritório/)).not.toBeInTheDocument();
    expect(screen.getByText(/os vínculos são criados no escritório/i)).toHaveTextContent(
      'Os vínculos são criados no escritório Escritório A.',
    );
    expect(calls((u) => u.startsWith('/escritorios'))).toHaveLength(0);
  });

  test.each(['advogado', 'assistente'])(
    'Vincular como %s envia user_id, papel e o escritório atual a POST /vinculos',
    async (role) => {
      renderIt();
      await screen.findByText('Gestão de Vínculos');
      fireEvent.change(screen.getByLabelText(/login do usuário/i), { target: { value: 'test.login' } });
      fireEvent.change(screen.getByLabelText(/^Papel/), { target: { value: role } });
      fireEvent.click(screen.getByRole('button', { name: /vincular/i }));
      await waitFor(() => expect(postVinculos()).toHaveLength(1));
      expect(JSON.parse(postVinculos()[0][1].body)).toEqual({
        user_id: '00000000-0000-0000-0000-000000000001',
        escritorio_id: 'esc-a',
        role,
      });
    },
  );

  test('vínculo criado mostra aviso de sucesso e busca a tabela de novo', async () => {
    renderIt();
    await findLinha('outra.pessoa');
    const antes = listGets().length;
    await submitAssistente();
    expect(await within(notifications()).findByText('Vínculo criado.')).toBeInTheDocument();
    await waitFor(() => expect(listGets().length).toBeGreaterThan(antes));
  });

  test('login desconhecido mostra "Usuário não encontrado" e não envia', async () => {
    renderIt();
    await screen.findByText('Gestão de Vínculos');
    fireEvent.change(screen.getByLabelText(/login do usuário/i), { target: { value: 'ninguem' } });
    fireEvent.click(screen.getByRole('button', { name: /vincular/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Usuário não encontrado');
    expect(postVinculos()).toHaveLength(0);
  });

  test('erro da API ao vincular aparece como aviso de erro', async () => {
    const base = global.fetch as any;
    global.fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === '/vinculos' && init?.method === 'POST') {
        return Promise.resolve(okJson({ detail: 'vínculo já existe' }, 409));
      }
      return base(input, init);
    }) as any;
    renderIt();
    await submitAssistente();
    expect(await within(notifications()).findByText(/vínculo já existe/)).toBeInTheDocument();
  });

  test('não pede OAB no formulário: a OAB vive no cadastro do usuário', async () => {
    renderIt();
    await screen.findByText('Gestão de Vínculos');
    expect(screen.queryByLabelText(/OAB número/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/OAB UF/i)).not.toBeInTheDocument();
  });

  test('tabela lista os vínculos do escritório atual, inclusive de outros usuários, sem coluna Escritório', async () => {
    renderIt();
    const outra = await findLinha('outra.pessoa');
    expect(within(outra).getByText('assistente')).toBeInTheDocument();
    expect(within(outra).getByText('02/01/2023')).toBeInTheDocument();
    const minha = await findLinha('test.login');
    expect(within(minha).getByText('advogado')).toBeInTheDocument();
    expect(screen.getByText('2 registros')).toBeInTheDocument();
    expect(within(tabela()).queryByRole('columnheader', { name: 'Escritório' })).not.toBeInTheDocument();
    expect(listGets().map((c: any[]) => String(c[0]))).toContain(LISTA_URL);
    expect(calls((u) => u === '/vinculos/me')).toHaveLength(0);
  });

  test('"Remover" confirmado envia DELETE /vinculos/{id} e a linha some da lista', async () => {
    renderIt();
    const linhaV1 = await findLinha('test.login');

    fireEvent.click(within(linhaV1).getByRole('button', { name: /remover/i }));
    const confirmacao = await screen.findByRole('alertdialog', { name: /remover este vínculo/i });
    fireEvent.click(within(confirmacao).getByRole('button', { name: 'Remover' }));

    await waitFor(() => expect(calls((u, m) => u === '/vinculos/v1' && m === 'DELETE')).toHaveLength(1));
    await waitFor(() => expect(linhas()).toHaveLength(1));
    expect(within(tabela()).queryByText('test.login')).not.toBeInTheDocument();
  });

  test('"Remover" cancelado na confirmação não envia DELETE', async () => {
    renderIt();
    fireEvent.click(within(await findLinha('test.login')).getByRole('button', { name: /remover/i }));
    const confirmacao = await screen.findByRole('alertdialog', { name: /remover este vínculo/i });
    fireEvent.click(within(confirmacao).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());

    expect(calls((_u, m) => m === 'DELETE')).toHaveLength(0);
    expect(linhas()).toHaveLength(2);
  });
  test('sem escritório atual: formulário desabilitado, aviso explica e a tabela não é buscada', async () => {
    withOffice(null);
    renderIt();
    await screen.findByText('Gestão de Vínculos');
    const SEM = 'Sem escritório ativo: vincule-se a um escritório para gerenciar vínculos.';
    const nota = screen.getAllByText(SEM).find((el) => !tabela().contains(el));
    expect(nota).toBeInTheDocument();
    expect(screen.getByLabelText(/login do usuário/i)).toBeDisabled();
    expect(screen.getByLabelText(/^papel/i)).toBeDisabled();
    expect(screen.getByRole('button', { name: /vincular/i })).toBeDisabled();
    expect(within(tabela()).getByText(SEM)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/login do usuário/i), { target: { value: 'test.login' } });
    fireEvent.click(screen.getByRole('button', { name: /vincular/i }));
    await new Promise((r) => setTimeout(r, 20));
    expect(postVinculos()).toHaveLength(0);
    expect(listGets()).toHaveLength(0);
  });
  test('Filtrar por papel aplica ao mudar, na URL sem empilhar histórico; sem botão Filtrar nem filtro de escritório', async () => {
    renderIt();
    await findLinha('outra.pessoa');
    expect(screen.queryByRole('button', { name: 'Filtrar' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Filtrar por escritório')).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Filtrar por papel'), { target: { value: 'assistente' } });
    await waitFor(() => expect(linhas()).toHaveLength(1));
    expect(within(tabela()).getByText('outra.pessoa')).toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'rota' })).toHaveTextContent('REPLACE /admin/vinculos?role=assistente');

    fireEvent.change(screen.getByLabelText('Filtrar por papel'), { target: { value: '' } });
    await waitFor(() => expect(linhas()).toHaveLength(2));
  });

  test('Limpar filtros fica visível e habilitado mesmo sem filtro', async () => {
    renderIt();
    await findLinha('outra.pessoa');
    expect(screen.getByRole('button', { name: 'Limpar filtros' })).toBeEnabled();
  });

  test('Limpar filtros volta Filtrar por papel para Todos, mostra todos os vínculos e tira role e page da URL', async () => {
    renderAfterHome('/admin/vinculos?role=assistente&page=2');
    await waitFor(() => expect(screen.getByText('Gestão de Vínculos')).toBeInTheDocument());
    expect(screen.getByLabelText('Filtrar por papel')).toHaveDisplayValue('assistente');
    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }));
    expect(screen.getByLabelText('Filtrar por papel')).toHaveDisplayValue('Todos');
    await waitFor(() => expect(linhas()).toHaveLength(2));
    expect(screen.getByRole('status', { name: 'rota' })).toHaveTextContent(/ \/admin\/vinculos$/);
  });

  test('Limpar filtros troca a entrada do histórico: Voltar sai da lista', async () => {
    renderAfterHome('/admin/vinculos?role=assistente');
    await findLinha('outra.pessoa');
    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }));
    await waitFor(() => expect(screen.getByRole('status', { name: 'rota' })).toHaveTextContent(/ \/admin\/vinculos$/));
    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(await screen.findByText('inicio-page')).toBeInTheDocument();
  });

  test('Limpar filtros mantém o que foi digitado em Vincular e não envia vínculo', async () => {
    renderAfterHome('/admin/vinculos?role=assistente');
    await findLinha('outra.pessoa');
    fireEvent.change(screen.getByLabelText(/login do usuário/i), { target: { value: 'test.login' } });
    fireEvent.change(screen.getByLabelText(/^Papel/), { target: { value: 'assistente' } });
    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }));
    await waitFor(() => expect(linhas()).toHaveLength(2));
    expect(screen.getByLabelText(/login do usuário/i)).toHaveValue('test.login');
    expect(screen.getByLabelText(/^Papel/)).toHaveValue('assistente');
    await new Promise((r) => setTimeout(r, 20));
    expect(postVinculos()).toHaveLength(0);
  });
});
