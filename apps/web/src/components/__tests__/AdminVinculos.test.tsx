import React from 'react';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { vi, beforeEach, afterEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AdminVinculos } from '../AdminVinculos';
import { ToastProvider } from '../ui/Toast';
import { ConfirmProvider } from '../ui/useConfirm';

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
];

const VINCULOS = [
  {
    vinculo_id: "v1",
    user_id: "00000000-0000-0000-0000-000000000001",
    escritorio_id: "e1",
    role: "advogado",
    created_at: "2023-01-01T00:00:00Z",
  },
];

const ESCRITURIOS = [
  {
    id: "e1",
    razao_social: "Escritório Teste",
    nome_fantasia: "Escritório Teste",
    cnpj: "12.345.678/0000-01",
  },
];

const renderIt = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
    <ToastProvider>
      <ConfirmProvider>
        <AdminVinculos />
      </ConfirmProvider>
    </ToastProvider>
  </QueryClientProvider>
);

const notifications = () => screen.getByRole('region', { name: /Notificações/ });

const submitAssistente = async () => {
  await waitFor(() => expect(screen.getByText('Gestão de Vínculos')).toBeInTheDocument());
  fireEvent.change(screen.getByLabelText(/login do usuário/i), { target: { value: 'test.login' } });
  fireEvent.change(screen.getByLabelText(/papel/i), { target: { value: 'assistente' } });
  fireEvent.change(screen.getByLabelText(/escritório/i), { target: { value: 'e1' } });
  fireEvent.click(screen.getByRole('button', { name: /vincular/i }));
};

describe('AdminVinculos Issue 02', () => {
  let vinculosNoServidor = VINCULOS;

  beforeEach(() => {
    vinculosNoServidor = VINCULOS;
    global.fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      if (url === '/users' && method === 'GET') return Promise.resolve(okJson({ status: "listado", users: USERS }));
      if (url === '/vinculos/me' && method === 'GET') return Promise.resolve(okJson({ status: "listado", vinculos: vinculosNoServidor }));
      if (url === '/vinculos/v1' && method === 'DELETE') {
        vinculosNoServidor = vinculosNoServidor.filter((v) => v.vinculo_id !== 'v1');
        return Promise.resolve(okJson({ status: 'deletado' }));
      }
      if (url === '/escritorios' && method === 'GET') return Promise.resolve(okJson({ status: "listado", escritorios: ESCRITURIOS }));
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
    const posts = (global.fetch as any).mock.calls.filter((c: any[]) => String(c[0]) === '/vinculos' && c[1]?.method === 'POST');
    expect(posts).toHaveLength(0);
  });

  test('office selector dropdown appears in AdminVinculos form', async () => {
    renderIt();

    await waitFor(() => {
      expect(screen.getByText('Carregando vínculos…')).toBeInTheDocument();
    });

    // Wait for loading to complete - the form should render
    await waitFor(() => {
      expect(screen.getByText('Gestão de Vínculos')).toBeInTheDocument();
    });

    // Check that office selector dropdown is present
    const officeSelector = screen.getByLabelText(/escritório/i);
    expect(officeSelector).toBeInTheDocument();
    expect(officeSelector).toHaveValue('');
    expect(officeSelector).toBeInstanceOf(HTMLSelectElement);
  });

  test('form submits user_id (UUID), escritorio_id and role to POST /vinculos', async () => {
    renderIt();

    await waitFor(() => {
      expect(screen.getByText('Gestão de Vínculos')).toBeInTheDocument();
    });

    // Fill the form
    const loginInput = screen.getByLabelText(/login do usuário/i);
    fireEvent.change(loginInput, { target: { value: "test.login" } });

    const roleSelect = screen.getByLabelText(/papel/i);
    fireEvent.change(roleSelect, { target: { value: "advogado" } });

    const officeSelector = screen.getByLabelText(/escritório/i);
    // Select first office option
    fireEvent.change(officeSelector, { target: { value: "e1" } });

    const submitButton = screen.getByRole('button', { name: /vincular/i });
    fireEvent.click(submitButton);

    // Verify POST /vinculos was called with selected escritorio_id
    await waitFor(() => {
      const postCalls = (global.fetch as any).mock.calls.filter(
        (call: any[]) => String(call[0]) === '/vinculos' && call[1]?.method === 'POST'
      );
      expect(postCalls.length).toBeGreaterThan(0);
      const payload = JSON.parse(postCalls[0][1].body);
      expect(payload).toEqual({
        user_id: "00000000-0000-0000-0000-000000000001",
        escritorio_id: "e1",
        role: "advogado",
      });
    });
  });

  test('form submits user_id (UUID), escritorio_id and role when papel é assistente (no OAB)', async () => {
    renderIt();

    await waitFor(() => {
      expect(screen.getByText('Gestão de Vínculos')).toBeInTheDocument();
    });

    // Fill the form
    const loginInput = screen.getByLabelText(/login do usuário/i);
    fireEvent.change(loginInput, { target: { value: "test.login" } });

    const roleSelect = screen.getByLabelText(/papel/i);
    fireEvent.change(roleSelect, { target: { value: "assistente" } });

    const officeSelector = screen.getByLabelText(/escritório/i);
    fireEvent.change(officeSelector, { target: { value: "e1" } });

    const submitButton = screen.getByRole('button', { name: /vincular/i });
    fireEvent.click(submitButton);

    // Verify POST /vinculos was called with user_id UUID, escritorio e role
    await waitFor(() => {
      const postCalls = (global.fetch as any).mock.calls.filter(
        (call: any[]) => String(call[0]) === '/vinculos' && call[1]?.method === 'POST'
      );
      expect(postCalls.length).toBeGreaterThan(0);
      const payload = JSON.parse(postCalls[0][1].body);
      expect(payload).toEqual({
        user_id: "00000000-0000-0000-0000-000000000001",
        escritorio_id: "e1",
        role: "assistente",
      });
    });
  });

  test('vínculo criado mostra aviso de sucesso', async () => {
    renderIt();
    await submitAssistente();
    expect(await within(notifications()).findByText('Vínculo criado.')).toBeInTheDocument();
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

  test('"Remover" confirmado envia DELETE /vinculos/{id} e a linha some da lista', async () => {
    renderIt();

    await screen.findByText('Gestão de Vínculos');
    expect(screen.getByText('e1', { selector: 'td' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /remover/i }));
    const confirmacao = await screen.findByRole('alertdialog', { name: /remover este vínculo/i });
    fireEvent.click(within(confirmacao).getByRole('button', { name: 'Remover' }));

    await waitFor(() => {
      const deleteCalls = (global.fetch as any).mock.calls.filter(
        (call: any[]) => String(call[0]) === '/vinculos/v1' && call[1]?.method === 'DELETE'
      );
      expect(deleteCalls).toHaveLength(1);
    });
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /remover/i })).not.toBeInTheDocument();
    });
  });

  test('"Remover" cancelado na confirmação não envia DELETE', async () => {
    renderIt();

    await screen.findByText('Gestão de Vínculos');
    fireEvent.click(screen.getByRole('button', { name: /remover/i }));
    const confirmacao = await screen.findByRole('alertdialog', { name: /remover este vínculo/i });
    fireEvent.click(within(confirmacao).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());

    const deleteCalls = (global.fetch as any).mock.calls.filter(
      (call: any[]) => call[1]?.method === 'DELETE'
    );
    expect(deleteCalls).toHaveLength(0);
    expect(screen.getByRole('button', { name: /remover/i })).toBeInTheDocument();
  });
});
