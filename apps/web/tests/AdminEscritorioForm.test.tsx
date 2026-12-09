import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { vi } from 'vitest';
import { AdminEscritorioForm } from '../src/components/AdminEscritorioForm';
import { ToastProvider } from '../src/components/ui/Toast';

const okJson = (o: unknown, status = 201) =>
  new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });

const qc = new QueryClient({
  defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
});

const renderForm = () => render(
  <QueryClientProvider client={qc}>
    <MemoryRouter>
      <AdminEscritorioForm />
    </MemoryRouter>
  </QueryClientProvider>,
  { wrapper: ToastProvider },
);

describe('AdminEscritorioForm — máscaras e integração', () => {
  it('renderiza só os campos do Escritório (sem CEP)', () => {
    renderForm();
    expect(screen.getByLabelText(/Razão Social/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Nome Fantasia/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/CNPJ/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Endereço/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Telefone/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/E-mail/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/CEP/i)).not.toBeInTheDocument();
    expect(screen.getAllByRole('textbox')).toHaveLength(6);
  });

  it('renderiza input CNPJ com máscara', () => {
    renderForm();
    const input = screen.getByLabelText(/CNPJ/i);
    fireEvent.change(input, { target: { value: '12345678000199' } });
    expect(input).toHaveValue('12.345.678/0001-99');
  });

  it('renderiza input Telefone com máscara', () => {
    renderForm();
    const input = screen.getByLabelText(/Telefone/i);
    fireEvent.change(input, { target: { value: '11987654321' } });
    expect(input).toHaveValue('(11) 98765-4321');
  });

  it('não envia payload sem CNPJ válido', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    
    renderForm();
    fireEvent.change(screen.getByLabelText(/CNPJ/i), { target: { value: 'INVALIDCNPJ' } });
    fireEvent.submit(screen.getByRole('button', { name: /Salvar/i }));
    await waitFor(() => expect(fetchMock).not.toHaveBeenCalled());
  });
});

const ESCRITORIO = {
  escritorio_id: 'esc-1',
  razao_social: 'Silva & Associados Ltda',
  nome_fantasia: 'Silva Advocacia',
  cnpj: '11222333000181',
  endereco: 'Rua das Flores, 100',
  telefone: '11987654321',
  email: 'contato@silva.adv.br',
  responsavel_id: '6f1c2a9e-1b2c-4d5e-8f90-123456789abc',
  created_at: null,
  updated_at: null,
};

const renderEdit = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter initialEntries={['/admin/escritorios/esc-1/edit']}>
      <Routes>
        <Route path="/admin/escritorios/:id/edit" element={<AdminEscritorioForm />} />
        <Route path="/admin/escritorios" element={<h1>Lista de Escritórios</h1>} />
      </Routes>
    </MemoryRouter>
  </QueryClientProvider>,
  { wrapper: ToastProvider },
);

const notifications = () => screen.getByRole('region', { name: /Notificações/ });

describe('AdminEscritorioForm — edição', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('preenche o formulário com os valores atuais do Escritório', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => okJson({ status: 'consultado', escritorio: ESCRITORIO }, 200)));
    renderEdit();

    expect(await screen.findByDisplayValue('Silva & Associados Ltda')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Silva Advocacia')).toBeInTheDocument();
    expect(screen.getByDisplayValue('11.222.333/0001-81')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Rua das Flores, 100')).toBeInTheDocument();
    expect(screen.getByDisplayValue('(11) 98765-4321')).toBeInTheDocument();
    expect(screen.getByDisplayValue('contato@silva.adv.br')).toBeInTheDocument();
  });

  it('após salvar com sucesso volta para a lista de Escritórios do admin', async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) =>
      init?.method === 'PUT'
        ? okJson({ status: 'atualizado', escritorio: ESCRITORIO }, 200)
        : okJson({ status: 'consultado', escritorio: ESCRITORIO }, 200));
    vi.stubGlobal('fetch', fetchMock);
    renderEdit();

    await screen.findByDisplayValue('Silva & Associados Ltda');
    fireEvent.click(screen.getByRole('button', { name: /Salvar/i }));

    expect(await screen.findByRole('heading', { name: 'Lista de Escritórios' })).toBeInTheDocument();
    expect(within(notifications()).getByText('Escritório atualizado.')).toBeInTheDocument();
    const put = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT');
    expect(put?.[0]).toContain('/escritorios/esc-1');
    expect(JSON.parse(String(put?.[1]?.body))).toMatchObject({
      razao_social: 'Silva & Associados Ltda',
      responsavel_id: ESCRITORIO.responsavel_id,
    });
  });

  it('erro da API ao salvar aparece como aviso de erro e permanece no formulário', async () => {
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) =>
      init?.method === 'PUT'
        ? okJson({ detail: 'conflito' }, 409)
        : okJson({ status: 'consultado', escritorio: ESCRITORIO }, 200)));
    renderEdit();

    await screen.findByDisplayValue('Silva & Associados Ltda');
    fireEvent.click(screen.getByRole('button', { name: /Salvar/i }));

    expect(await within(notifications()).findByText('Erro na API (409).')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Lista de Escritórios' })).not.toBeInTheDocument();
  });
});
