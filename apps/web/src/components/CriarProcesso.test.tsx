import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { vi, beforeEach, afterEach } from 'vitest';
import { CriarProcesso } from './CriarProcesso';
import { useAuth as _useAuth } from '../hooks/useAuth';

vi.mock('../hooks/useAuth', () => ({ useAuth: vi.fn() }));
const mockUseAuth = vi.mocked(_useAuth);

const okJson = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });

const renderForm = (role: string) => {
  mockUseAuth.mockReturnValue({
    user: { id: 'u1', nome: 'Test', login: 't', role },
    isAuthenticated: true,
    loading: false,
    login: vi.fn(),
    logout: vi.fn(),
    logoutError: null,
  } as any);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/processos/novo']}>
        <Routes>
          <Route path="/processos/novo" element={<CriarProcesso />} />
          <Route path="/processos/:id" element={<div>detalhe-page</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
};

const fillValid = () => {
  fireEvent.change(screen.getByLabelText(/Número do Processo/i), { target: { value: '1234567-89.2026.1.23.4567' } });
  fireEvent.change(screen.getByLabelText(/data.*autua/i), { target: { value: '2026-02-01' } });
  fireEvent.change(screen.getByLabelText(/^Área$/i), { target: { value: 'Trabalhista' } });
  fireEvent.change(screen.getByLabelText(/^Rito$/i), { target: { value: 'Ordinario' } });
  fireEvent.change(screen.getByLabelText(/id_cliente/i), { target: { value: '11111111-1111-1111-1111-111111111111' } });
  fireEvent.change(screen.getByLabelText(/id_reclamado/i), { target: { value: '22222222-2222-2222-2222-222222222222' } });
};

describe('CriarProcesso', () => {
  beforeEach(() => {
    global.fetch = vi.fn(() =>
      Promise.resolve(okJson({ status: 'criado', processo: { id: 'p-new', processo_id: 'p-new', numero_processo: '1234567-89.2026.1.23.4567' } }, 201))
    ) as any;
  });
  afterEach(() => vi.clearAllMocks());

  test('renderiza campos', () => {
    renderForm('advogado');
    expect(screen.getByLabelText(/Número do Processo/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/data.*autua/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Área$/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Rito$/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/id_cliente/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/id_reclamado/i)).toBeInTheDocument();
  });

  test('assistente não vê valor_causa; advogado vê', () => {
    const { unmount } = renderForm('assistente');
    expect(screen.queryByLabelText(/valor.*causa/i)).not.toBeInTheDocument();
    unmount();
    renderForm('advogado');
    expect(screen.getByLabelText(/valor.*causa/i)).toBeInTheDocument();
  });

  test('submit válido envia body correto e navega para /processos/:id', async () => {
    renderForm('advogado');
    fillValid();
    fireEvent.change(screen.getByLabelText(/valor.*causa/i), { target: { value: '15000.50' } });
    fireEvent.click(screen.getByRole('button', { name: /criar/i }));
    await waitFor(() => expect(screen.getByText('detalhe-page')).toBeInTheDocument());
    const call = (global.fetch as any).mock.calls.find((c: any[]) => String(c[0]) === '/processos');
    expect(call).toBeTruthy();
    const body = JSON.parse(call[1].body);
    expect(body).toMatchObject({
      status: 'criado',
      numero_processo: '1234567-89.2026.1.23.4567',
      id_area: 'Trabalhista',
      id_rito: 'Ordinario',
      id_cliente: '11111111-1111-1111-1111-111111111111',
      id_reclamado: '22222222-2222-2222-2222-222222222222',
      valor_causa: '15000.50',
    });
  });

  test('assistente não envia valor_causa mesmo preenchido via DOM ausente', async () => {
    renderForm('assistente');
    fillValid();
    fireEvent.click(screen.getByRole('button', { name: /criar/i }));
    await waitFor(() => expect(screen.getByText('detalhe-page')).toBeInTheDocument());
    const call = (global.fetch as any).mock.calls.find((c: any[]) => String(c[0]) === '/processos');
    const body = JSON.parse(call[1].body);
    expect(body).not.toHaveProperty('valor_causa');
  });

  test('erro 403 exibe role="alert"', async () => {
    global.fetch = vi.fn(() => Promise.resolve(okJson({ detail: 'forbidden' }, 403))) as any;
    renderForm('advogado');
    fillValid();
    fireEvent.click(screen.getByRole('button', { name: /criar/i }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });

  test('erro 400 exibe role="alert"', async () => {
    global.fetch = vi.fn(() => Promise.resolve(okJson({ detail: 'numero inválido' }, 400))) as any;
    renderForm('admin');
    fillValid();
    fireEvent.click(screen.getByRole('button', { name: /criar/i }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });

  test('numero_processo fora do padrão CNJ exibe alert e não chama fetch', async () => {
    renderForm('advogado');
    fillValid();
    fireEvent.change(screen.getByLabelText(/Número do Processo/i), { target: { value: '123' } });
    fireEvent.click(screen.getByRole('button', { name: /criar/i }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    const call = (global.fetch as any).mock.calls.find((c: any[]) => String(c[0]) === '/processos');
    expect(call).toBeUndefined();
  });

  test('numero_processo vazio não exibe erro e envia null', async () => {
    renderForm('advogado');
    fillValid();
    fireEvent.change(screen.getByLabelText(/Número do Processo/i), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /criar/i }));
    await waitFor(() => expect(screen.getByText('detalhe-page')).toBeInTheDocument());
    const call = (global.fetch as any).mock.calls.find((c: any[]) => String(c[0]) === '/processos');
    expect(call).toBeTruthy();
    const body = JSON.parse(call[1].body);
    expect(body.numero_processo).toBeNull();
  });
});
