import React from 'react';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { vi, beforeEach, afterEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AdminVinculos } from '../AdminVinculos';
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
    <ConfirmProvider>
      <AdminVinculos />
    </ConfirmProvider>
  </QueryClientProvider>
);

describe('AdminVinculos Issue 02', () => {
  beforeEach(() => {
    global.fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      if (url === '/users' && method === 'GET') return Promise.resolve(okJson({ status: "listado", users: USERS }));
      if (url === '/vinculos/me' && method === 'GET') return Promise.resolve(okJson({ status: "listado", vinculos: VINCULOS }));
      if (url === '/escritorios' && method === 'GET') return Promise.resolve(okJson({ status: "listado", escritorios: ESCRITURIOS }));
      if (url === '/vinculos' && method === 'POST') return Promise.resolve(okJson({ status: 'ok' }, 201));
      return Promise.resolve(okJson({ detail: 'nf' }, 404));
    }) as any;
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

    const oabNumeroInput = screen.getByLabelText(/OAB número/i);
    fireEvent.change(oabNumeroInput, { target: { value: "OAB-12345" } });

    const oabUflabel = screen.getByLabelText(/OAB UF/i);
    fireEvent.change(oabUflabel, { target: { value: "UF-RJ" } });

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

  const vinculosFetches = () =>
    (global.fetch as any).mock.calls.filter((c: any[]) => String(c[0]) === '/vinculos/me').length;

  test('Remover pede confirmação; Cancelar não faz nada', async () => {
    renderIt();
    fireEvent.click(await screen.findByRole('button', { name: 'Remover' }));
    const confirmacao = await screen.findByRole('alertdialog', { name: /remover este vínculo/i });
    const antes = vinculosFetches();
    fireEvent.click(within(confirmacao).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(vinculosFetches()).toBe(antes);
  });

  test('Remover confirmado recarrega os vínculos', async () => {
    renderIt();
    fireEvent.click(await screen.findByRole('button', { name: 'Remover' }));
    const confirmacao = await screen.findByRole('alertdialog', { name: /remover este vínculo/i });
    const antes = vinculosFetches();
    fireEvent.click(within(confirmacao).getByRole('button', { name: 'Remover' }));
    await waitFor(() => expect(vinculosFetches()).toBeGreaterThan(antes));
  });
});
