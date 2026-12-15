import React from 'react';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AdminUsuarios } from './AdminUsuarios';
import { ToastProvider } from '../../ui/Toast';
import { useCurrentOffice, type Office } from '../../contexts/OfficeContext';

vi.mock('../../contexts/OfficeContext', () => ({ useCurrentOffice: vi.fn() }));

const ESCRITORIO_A: Office = {
  escritorio_id: 'esc-a', razao_social: 'Escritório A Ltda', nome_fantasia: 'Escritório A', cnpj: '12.345.678/0001-12',
};

const withOffice = (office: Office | null) => vi.mocked(useCurrentOffice).mockReturnValue({
  offices: office ? [office] : [], currentOffice: office, currentVinculo: null, loading: false, error: null,
  setCurrentOffice: async () => {}, refresh: async () => {},
});

const okJson = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });

const USERS = [
  { user_id: 'uuid-ana', login: 'ana', nome: 'Ana Admin', role: 'admin', ativo: true },
  { user_id: 'uuid-bob', login: 'bob', nome: 'Bob Adv', role: 'advogado', ativo: false },
];

/** Resposta do POST /users como o backend a devolve: o usuário e o vínculo criado (ou null). */
const criado = (body: { login: string; nome: string; role: string; escritorio_id?: string }) => ({
  status: 'ok',
  user_id: 'uuid-novo', login: body.login, nome: body.nome, role: body.role, ativo: true,
  vinculo: body.escritorio_id && body.role !== 'admin'
    ? { vinculo_id: 'vin-novo', user_id: 'uuid-novo', escritorio_id: body.escritorio_id, role: body.role, created_at: null }
    : null,
});

const renderIt = (url = '/admin/usuarios') => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
    <ToastProvider>
      <MemoryRouter initialEntries={[url]}><AdminUsuarios /></MemoryRouter>
    </ToastProvider>
  </QueryClientProvider>
);

const postUsers = () =>
  (global.fetch as any).mock.calls.find(([u, i]: any[]) => String(u) === '/users' && i?.method === 'POST');

/** Preenche login, nome, papel e senha do formulário de criação. */
const preencher = (role: string) => {
  fireEvent.change(screen.getByLabelText(/^login/i), { target: { value: 'caio' } });
  fireEvent.change(screen.getByLabelText(/^nome/i), { target: { value: 'Caio Novo' } });
  fireEvent.change(screen.getByLabelText(/^papel/i), { target: { value: role } });
  fireEvent.change(screen.getByLabelText(/^senha/i), { target: { value: 'Secreta1!' } });
};

const tabela = () => screen.getByRole('table', { name: 'Usuários' });

const notifications = () => screen.getByRole('region', { name: /Notificações/ });

describe('AdminUsuarios', () => {
  beforeEach(() => {
    withOffice(ESCRITORIO_A);
    global.fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      if (url === '/users' && method === 'GET') return Promise.resolve(okJson({ users: USERS }));
      if (url === '/users' && method === 'POST') return Promise.resolve(okJson(criado(JSON.parse(String(init?.body))), 201));
      if (url.endsWith('/desativar')) return Promise.resolve(okJson({ detail: 'último admin ativo' }, 409));
      if (url.endsWith('/resetar-senha')) return Promise.resolve(okJson({ login: 'ana', senha_temporaria: 'TEMP123' }));
      return Promise.resolve(okJson({ detail: 'nf' }, 404));
    }) as any;
  });

  test('cria assistente vinculado ao escritório atual, sem OAB, e o aviso nomeia o escritório', async () => {
    renderIt();
    await waitFor(() => expect(screen.getByText('Ana Admin')).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText(/login/i), { target: { value: 'caio' } });
    fireEvent.change(screen.getByLabelText(/nome/i), { target: { value: 'Caio Novo' } });
    fireEvent.change(screen.getByLabelText(/papel/i), { target: { value: 'assistente' } });
    fireEvent.change(screen.getByLabelText(/senha/i), { target: { value: 'Secreta1!' } });
    fireEvent.click(screen.getByRole('button', { name: /criar/i }));
    await waitFor(() => {
      const post = (global.fetch as any).mock.calls.find(([u, i]: any[]) => String(u) === '/users' && i?.method === 'POST');
      expect(post).toBeTruthy();
      expect(JSON.parse(post[1].body)).toEqual({
        login: 'caio', nome: 'Caio Novo', role: 'assistente', password: 'Secreta1!', escritorio_id: 'esc-a',
      });
    });
    expect(await within(notifications()).findByText('Usuário criado e vinculado a Escritório A.')).toBeInTheDocument();
  });

  test('campos obrigatórios vazios mostram erro inline e não enviam', async () => {
    renderIt();
    await waitFor(() => expect(screen.getByText('Ana Admin')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /criar/i }));
    expect(await screen.findByText('Login: campo obrigatório.')).toBeInTheDocument();
    expect(screen.getByText('Nome: campo obrigatório.')).toBeInTheDocument();
    expect(screen.getByText('Senha: campo obrigatório.')).toBeInTheDocument();
    const post = (global.fetch as any).mock.calls.find(([u, i]: any[]) => String(u) === '/users' && i?.method === 'POST');
    expect(post).toBeUndefined();
  });

  test('desativar 409 → aviso de erro', async () => {
    renderIt();
    await waitFor(() => expect(screen.getByText('Ana Admin')).toBeInTheDocument());
    const btns = screen.getAllByRole('button', { name: /desativar/i });
    fireEvent.click(btns[0]);
    expect(await within(notifications()).findByText('último admin ativo')).toBeInTheDocument();
  });

  test('desativar e resetar senha usam o user_id na URL', async () => {
    renderIt();
    await waitFor(() => expect(screen.getByText('Ana Admin')).toBeInTheDocument());
    fireEvent.click(screen.getAllByRole('button', { name: /desativar/i })[0]);
    fireEvent.click(screen.getAllByRole('button', { name: /resetar senha/i })[1]);
    await waitFor(() => {
      const urls = (global.fetch as any).mock.calls.map((c: any[]) => String(c[0]));
      expect(urls).toContain('/users/uuid-ana/desativar');
      expect(urls).toContain('/users/uuid-bob/resetar-senha');
    });
  });

  test('tabela mostra situação e filtra por login ou nome enquanto digita, sem botão Filtrar', async () => {
    renderIt();
    await waitFor(() => expect(within(tabela()).getByText('Bob Adv')).toBeInTheDocument());
    expect(within(tabela()).getByText('Inativo')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Filtrar' })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Filtrar usuários'), { target: { value: 'BOB' } });
    expect(within(tabela()).queryByText('Ana Admin')).not.toBeInTheDocument();
    expect(within(tabela()).getByText('Bob Adv')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Filtrar usuários'), { target: { value: '' } });
    expect(within(tabela()).getByText('Ana Admin')).toBeInTheDocument();
    expect(within(tabela()).getByText('Bob Adv')).toBeInTheDocument();
  });

  test('Enter em Filtrar usuários não envia POST /users, mesmo com o formulário de criação válido', async () => {
    renderIt();
    await waitFor(() => expect(within(tabela()).getByText('Bob Adv')).toBeInTheDocument());
    preencher('assistente');
    const filtro = screen.getByLabelText('Filtrar usuários');
    fireEvent.change(filtro, { target: { value: 'bob' } });
    fireEvent.keyDown(filtro, { key: 'Enter', code: 'Enter' });
    fireEvent.keyPress(filtro, { key: 'Enter', code: 'Enter', charCode: 13 });
    fireEvent.submit(filtro);
    await new Promise((r) => setTimeout(r, 0));
    expect(postUsers()).toBeUndefined();
    expect(within(tabela()).getByText('Bob Adv')).toBeInTheDocument();

    // Controle: o formulário estava válido, então Criar envia exatamente o que foi preenchido.
    fireEvent.click(screen.getByRole('button', { name: /criar/i }));
    await waitFor(() => expect(postUsers()).toBeTruthy());
    expect(JSON.parse(postUsers()[1].body)).toEqual({
      login: 'caio', nome: 'Caio Novo', role: 'assistente', password: 'Secreta1!', escritorio_id: 'esc-a',
    });
  });

  test('nota sob o formulário nomeia o escritório atual', async () => {
    renderIt();
    expect(await screen.findByText('O usuário será vinculado ao escritório Escritório A.')).toBeInTheDocument();
  });

  test('sem escritório atual a nota avisa que o usuário será criado sem vínculo', async () => {
    withOffice(null);
    renderIt();
    expect(await screen.findByText('Sem escritório ativo: o usuário será criado sem vínculo.')).toBeInTheDocument();
  });

  test('advogado exige OAB nº e UF da OAB: vazios mostram erro inline e não enviam', async () => {
    renderIt();
    await waitFor(() => expect(screen.getByText('Ana Admin')).toBeInTheDocument());
    preencher('advogado');
    fireEvent.click(screen.getByRole('button', { name: /criar/i }));
    expect(await screen.findByText('OAB nº: campo obrigatório.')).toBeInTheDocument();
    expect(screen.getByText('UF da OAB: campo obrigatório.')).toBeInTheDocument();
    expect(postUsers()).toBeUndefined();
  });

  test('advogado com OAB envia escritório atual, oab_numero e oab_uf', async () => {
    renderIt();
    await waitFor(() => expect(screen.getByText('Ana Admin')).toBeInTheDocument());
    preencher('advogado');
    fireEvent.change(screen.getByLabelText(/^OAB nº/), { target: { value: '123456' } });
    fireEvent.change(screen.getByLabelText(/^UF da OAB/), { target: { value: 'SP' } });
    fireEvent.click(screen.getByRole('button', { name: /criar/i }));
    await waitFor(() => expect(postUsers()).toBeTruthy());
    expect(JSON.parse(postUsers()[1].body)).toEqual({
      login: 'caio', nome: 'Caio Novo', role: 'advogado', password: 'Secreta1!',
      escritorio_id: 'esc-a', oab_numero: '123456', oab_uf: 'SP',
    });
    expect(await within(notifications()).findByText('Usuário criado e vinculado a Escritório A.')).toBeInTheDocument();
  });

  test('trocar advogado por assistente esconde os campos de OAB e não os envia', async () => {
    renderIt();
    await waitFor(() => expect(screen.getByText('Ana Admin')).toBeInTheDocument());
    preencher('advogado');
    fireEvent.change(screen.getByLabelText(/^OAB nº/), { target: { value: '123456' } });
    fireEvent.change(screen.getByLabelText(/^papel/i), { target: { value: 'assistente' } });
    expect(screen.queryByLabelText(/^OAB nº/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/^UF da OAB/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /criar/i }));
    await waitFor(() => expect(postUsers()).toBeTruthy());
    const body = JSON.parse(postUsers()[1].body);
    expect(body).not.toHaveProperty('oab_numero');
    expect(body).not.toHaveProperty('oab_uf');
  });

  test('admin é criado sem escritorio_id e a nota diz que administradores não recebem vínculo', async () => {
    renderIt();
    await waitFor(() => expect(screen.getByText('Ana Admin')).toBeInTheDocument());
    preencher('admin');
    expect(screen.getByText(/Administradores não recebem vínculo\./)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /criar/i }));
    await waitFor(() => expect(postUsers()).toBeTruthy());
    expect(JSON.parse(postUsers()[1].body)).toEqual({ login: 'caio', nome: 'Caio Novo', role: 'admin', password: 'Secreta1!' });
    expect(await within(notifications()).findByText('Usuário criado.')).toBeInTheDocument();
  });

  test('sem escritório atual o assistente é criado sem escritorio_id', async () => {
    withOffice(null);
    renderIt();
    await waitFor(() => expect(screen.getByText('Ana Admin')).toBeInTheDocument());
    preencher('assistente');
    fireEvent.click(screen.getByRole('button', { name: /criar/i }));
    await waitFor(() => expect(postUsers()).toBeTruthy());
    expect(JSON.parse(postUsers()[1].body)).not.toHaveProperty('escritorio_id');
    expect(await within(notifications()).findByText('Usuário criado.')).toBeInTheDocument();
  });

  test.each([
    [422, 'vinculo com papel advogado exige oab preenchida'],
    [404, 'escritorio nao encontrado'],
  ])('erro %i da API ao criar → aviso com o detail', async (status, detail) => {
    vi.mocked(global.fetch).mockImplementationOnce(() => Promise.resolve(okJson({ users: USERS })));
    renderIt();
    await waitFor(() => expect(screen.getByText('Ana Admin')).toBeInTheDocument());
    vi.mocked(global.fetch).mockImplementationOnce(() => Promise.resolve(okJson({ detail }, status)));
    preencher('assistente');
    fireEvent.click(screen.getByRole('button', { name: /criar/i }));
    expect(await within(notifications()).findByText(detail)).toBeInTheDocument();
  });

  test('reset senha exibe senha_temporaria e oculta após ação', async () => {
    renderIt();
    await waitFor(() => expect(screen.getByText('Ana Admin')).toBeInTheDocument());
    const btns = screen.getAllByRole('button', { name: /resetar senha/i });
    fireEvent.click(btns[0]);
    await waitFor(() => expect(screen.getByText(/TEMP123/)).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /ocultar/i }));
    expect(screen.queryByText(/TEMP123/)).not.toBeInTheDocument();
  });
});
