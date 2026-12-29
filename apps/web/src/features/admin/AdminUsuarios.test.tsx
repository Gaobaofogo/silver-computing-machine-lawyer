import React from 'react';
import { act, render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { vi, beforeEach } from 'vitest';
import { MemoryRouter, Routes, Route, useLocation, useNavigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AdminUsuarios } from './AdminUsuarios';
import { ToastProvider } from '../../ui/Toast';
import { ConfirmProvider } from '../../ui/useConfirm';
import { useCurrentOffice, type Office } from '../../contexts/OfficeContext';

vi.mock('../../contexts/OfficeContext', () => ({ useCurrentOffice: vi.fn() }));

const ESCRITORIO_A: Office = {
  escritorio_id: 'esc-a', razao_social: 'Escritório A Ltda', nome_fantasia: 'Escritório A', cnpj: '12.345.678/0001-12',
};

const ESCRITORIO_B: Office = { ...ESCRITORIO_A, escritorio_id: 'esc-b', nome_fantasia: 'Escritório B' };

const withOffice = (office: Office | null) => vi.mocked(useCurrentOffice).mockReturnValue({
  offices: office ? [office] : [], currentOffice: office,
  currentVinculo: office && { vinculo_id: 'vin-ana', user_id: 'uuid-ana', escritorio_id: office.escritorio_id, role: 'advogado' },
  loading: false, error: null,
  switching: false, setCurrentOffice: () => {}, refresh: async () => {},
});

const okJson = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });

const USERS = [
  { user_id: 'uuid-ana', login: 'ana', nome: 'Ana Admin', role: 'admin', ativo: true },
  { user_id: 'uuid-bob', login: 'bob', nome: 'Bob Adv', role: 'advogado', ativo: false },
];

interface VinculoFake { vinculo_id: string; user_id: string; escritorio_id: string; role: string; created_at: string | null }
const VINCULO_BOB: VinculoFake = {
  vinculo_id: 'vin-bob', user_id: 'uuid-bob', escritorio_id: 'esc-a', role: 'assistente', created_at: '2023-01-02T12:00:00',
};
/** Vínculos de todos os Escritórios; o servidor falso responde só os do pedido e muda a lista em POST e DELETE. */
let vinculosNoServidor: VinculoFake[];
/** Resposta de GET /vinculos/escritorio/{id} no lugar da padrão (demorada, erro). */
let responderVinculos: (() => Promise<Response>) | null;

/** Resposta do POST /users como o backend a devolve: o usuário e o vínculo criado. */
const criado = (body: { login: string; nome: string; role: string; escritorio_id: string }) => ({
  user_id: 'uuid-novo', login: body.login, nome: body.nome, role: body.role, ativo: true,
  vinculo: { vinculo_id: 'vin-novo', user_id: 'uuid-novo', escritorio_id: body.escritorio_id, role: body.role, created_at: null },
});

const renderIt = (url = '/admin/usuarios') => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
    <ToastProvider>
      <ConfirmProvider>
        <MemoryRouter initialEntries={[url]}><AdminUsuarios /><LocationProbe /></MemoryRouter>
      </ConfirmProvider>
    </ToastProvider>
  </QueryClientProvider>
);

const LocationProbe: React.FC = () => {
  const loc = useLocation();
  return <div data-testid="location">{loc.pathname + loc.search}</div>;
};

// Abre a lista depois de outra página, com um botão que volta no histórico.
const renderAfterHome = (url: string) => {
  const Back: React.FC = () => {
    const navigate = useNavigate();
    return <button type="button" onClick={() => navigate(-1)}>Voltar</button>;
  };
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ToastProvider>
        <ConfirmProvider>
          <MemoryRouter initialEntries={['/inicio', url]} initialIndex={1}>
            <Routes>
              <Route path="/inicio" element={<div>inicio-page</div>} />
              <Route path="/admin/usuarios" element={<><AdminUsuarios /><LocationProbe /><Back /></>} />
            </Routes>
          </MemoryRouter>
        </ConfirmProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
};

const postUsers = () =>
  (global.fetch as any).mock.calls.find(([u, i]: any[]) => String(u) === '/users' && i?.method === 'POST');

/** Senha que atende à política de senha (ADR-0006 §5). */
const SENHA = 'Secreta123!';

const dialogo = () => screen.getByRole('dialog', { name: 'Novo Usuário' });
const noModal = () => within(dialogo());

/** Abre o modal "Novo Usuário" e devolve o diálogo. */
const abrir = async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'Novo Usuário' }));
  return screen.findByRole('dialog', { name: 'Novo Usuário' });
};

/** Preenche login, nome, papel e senha do formulário de criação, dentro do modal. */
const preencher = (role: string) => {
  fireEvent.change(noModal().getByLabelText(/^login/i), { target: { value: 'caio' } });
  fireEvent.change(noModal().getByLabelText(/^nome/i), { target: { value: 'Caio Novo' } });
  fireEvent.change(noModal().getByLabelText(/^papel/i), { target: { value: role } });
  fireEvent.change(noModal().getByLabelText(/^senha/i), { target: { value: SENHA } });
};

const criar = () => fireEvent.click(noModal().getByRole('button', { name: /criar|salvando/i }));

const tabela = () => screen.getByRole('table', { name: 'Usuários' });

/** Linha da tabela do usuário com este nome. */
const linha = async (nome: string) => (await within(tabela()).findByText(nome)).closest('tr') as HTMLElement;

/** Nomes das linhas visíveis, na ordem. */
const nomes = () =>
  within(tabela()).getAllByRole('row').slice(1).map((r) => within(r).queryAllByRole('cell')[1]?.textContent);

const pedidosDeVinculos = () =>
  (global.fetch as any).mock.calls.filter(([u]: any[]) => String(u).startsWith('/vinculos')).map(([u, i]: any[]) => `${i?.method ?? 'GET'} ${u}`);

const notifications = () => screen.getByRole('region', { name: /Notificações/ });

const REGRAS = ['Ao menos 10 caracteres', 'Ao menos 1 número', 'Ao menos 1 símbolo', 'Ao menos 1 letra maiúscula'];

/** Lista de regras da política de senha que a descrição acessível do campo Senha referencia. */
const checklist = () => {
  const senha = noModal().getByLabelText(/^senha/i);
  const ids = (senha.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean);
  const lista = ids
    .map((id) => document.getElementById(id))
    .map((el) => (el?.tagName === 'UL' ? el : el?.querySelector('ul')))
    .find(Boolean);
  expect(lista).toBeTruthy();
  return lista as HTMLElement;
};

/** Item da checklist com o texto da regra. */
const regra = (texto: string) =>
  within(checklist()).getAllByRole('listitem').find((li) => li.textContent?.includes(texto))!;

/** Estado anunciado do item: "atendido" ou "não atendido". */
const estado = (texto: string) => (regra(texto).textContent?.includes('não atendido') ? 'não atendido' : 'atendido');

const digitarSenha = (valor: string) =>
  fireEvent.change(noModal().getByLabelText(/^senha/i), { target: { value: valor } });

describe('AdminUsuarios', () => {
  beforeEach(() => {
    withOffice(ESCRITORIO_A);
    vinculosNoServidor = [VINCULO_BOB];
    responderVinculos = null;
    global.fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      if (url === '/users' && method === 'GET') return Promise.resolve(okJson({ users: USERS }));
      if (url === '/users' && method === 'POST') return Promise.resolve(okJson(criado(JSON.parse(String(init?.body))), 201));
      const lista = /^\/vinculos\/escritorio\/(.+)$/.exec(url);
      if (lista && method === 'GET') {
        return responderVinculos?.() ??
          Promise.resolve(okJson({ status: 'listado', vinculos: vinculosNoServidor.filter((v) => v.escritorio_id === lista[1]) }));
      }
      if (url === '/vinculos' && method === 'POST') {
        const vinculo = { ...JSON.parse(String(init?.body)), vinculo_id: 'vin-criado', created_at: '2026-12-02T12:00:00' };
        vinculosNoServidor = [...vinculosNoServidor, vinculo];
        return Promise.resolve(okJson({ status: 'criado', vinculo }, 201));
      }
      if (url.startsWith('/vinculos/') && method === 'DELETE') {
        vinculosNoServidor = vinculosNoServidor.filter((v) => `/vinculos/${v.vinculo_id}` !== url);
        return Promise.resolve(okJson({ status: 'deletado' }));
      }
      if (url.endsWith('/desativar')) return Promise.resolve(okJson({ detail: 'último admin ativo' }, 409));
      if (url.endsWith('/resetar-senha')) return Promise.resolve(okJson({ login: 'ana', senha_temporaria: 'TEMP123' }));
      return Promise.resolve(okJson({ detail: 'nf' }, 404));
    }) as any;
  });

  test('cria assistente vinculado ao escritório atual, sem OAB, e o aviso nomeia o escritório', async () => {
    renderIt();
    await waitFor(() => expect(screen.getByText('Ana Admin')).toBeInTheDocument());
    await abrir();
    preencher('assistente');
    criar();
    await waitFor(() => {
      expect(postUsers()).toBeTruthy();
      expect(JSON.parse(postUsers()[1].body)).toEqual({
        login: 'caio', nome: 'Caio Novo', role: 'assistente', password: SENHA, escritorio_id: 'esc-a',
      });
    });
    expect(await within(notifications()).findByText('Usuário criado e vinculado a Escritório A.')).toBeInTheDocument();
  });

  test('sem campos de criação na página até clicar em Novo Usuário', async () => {
    renderIt();
    await waitFor(() => expect(screen.getByText('Ana Admin')).toBeInTheDocument());
    expect(screen.queryByLabelText(/^login/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/^senha/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /criar/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/será vinculado ao escritório/)).not.toBeInTheDocument();
    const dlg = await abrir();
    expect(within(dlg).getByLabelText(/^login/i)).toBeInTheDocument();
    expect(within(dlg).getByLabelText(/^senha/i)).toBeInTheDocument();
  });

  test('sucesso fecha o modal, mostra o aviso e recarrega a lista com o novo usuário', async () => {
    renderIt();
    await waitFor(() => expect(within(tabela()).getByText('Ana Admin')).toBeInTheDocument());
    const getsAntes = (global.fetch as any).mock.calls.filter(([u, i]: any[]) => String(u) === '/users' && (i?.method ?? 'GET') === 'GET').length;
    const comNovo = [...USERS, { user_id: 'uuid-novo', login: 'caio', nome: 'Caio Novo', role: 'assistente', ativo: true }];
    const base = vi.mocked(global.fetch).getMockImplementation()!;
    vi.mocked(global.fetch).mockImplementation((input: any, init?: any) =>
      String(input) === '/users' && (init?.method ?? 'GET') === 'GET' && postUsers()
        ? Promise.resolve(okJson({ users: comNovo }))
        : base(input, init));
    await abrir();
    preencher('assistente');
    criar();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await within(notifications()).findByText('Usuário criado e vinculado a Escritório A.')).toBeInTheDocument();
    expect(await within(tabela()).findByText('Caio Novo')).toBeInTheDocument();
    const getsDepois = (global.fetch as any).mock.calls.filter(([u, i]: any[]) => String(u) === '/users' && (i?.method ?? 'GET') === 'GET').length;
    expect(getsDepois).toBeGreaterThan(getsAntes);
  });

  test('enquanto salva, Criar fica ocupado e o modal não fecha', async () => {
    renderIt();
    await waitFor(() => expect(screen.getByText('Ana Admin')).toBeInTheDocument());
    let liberar!: (r: Response) => void;
    vi.mocked(global.fetch).mockImplementationOnce(() => new Promise<Response>((res) => { liberar = res; }));
    await abrir();
    preencher('assistente');
    criar();
    const botao = await noModal().findByRole('button', { name: /salvando/i });
    expect(botao).toBeDisabled();
    expect(botao).toHaveAttribute('aria-busy', 'true');
    expect(noModal().getByRole('button', { name: 'Cancelar' })).toBeDisabled();
    fireEvent.keyDown(dialogo(), { key: 'Escape' });
    fireEvent.click(noModal().getByRole('button', { name: 'Fechar' }));
    expect(dialogo()).toBeInTheDocument();
    liberar(okJson(criado({ login: 'caio', nome: 'Caio Novo', role: 'assistente', escritorio_id: 'esc-a' }), 201));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  test('Cancelar fecha sem POST e reabrir mostra o formulário vazio com Papel advogado', async () => {
    renderIt();
    await waitFor(() => expect(screen.getByText('Ana Admin')).toBeInTheDocument());
    await abrir();
    preencher('assistente');
    fireEvent.click(noModal().getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(postUsers()).toBeUndefined();
    const dlg = await abrir();
    expect(within(dlg).getByLabelText(/^login/i)).toHaveValue('');
    expect(within(dlg).getByLabelText(/^nome/i)).toHaveValue('');
    expect(within(dlg).getByLabelText(/^senha/i)).toHaveValue('');
    expect(within(dlg).getByLabelText(/^papel/i)).toHaveValue('advogado');
    expect(within(dlg).getByLabelText(/^OAB nº/)).toBeInTheDocument();
  });

  test('Escape fecha o modal sem salvar', async () => {
    renderIt();
    await waitFor(() => expect(screen.getByText('Ana Admin')).toBeInTheDocument());
    await abrir();
    preencher('assistente');
    fireEvent.keyDown(dialogo(), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(postUsers()).toBeUndefined();
  });

  test('X do modal fecha sem salvar', async () => {
    renderIt();
    await waitFor(() => expect(screen.getByText('Ana Admin')).toBeInTheDocument());
    await abrir();
    preencher('assistente');
    fireEvent.click(noModal().getByRole('button', { name: 'Fechar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(postUsers()).toBeUndefined();
  });

  test('clique no fundo fecha o modal sem salvar', async () => {
    renderIt();
    await waitFor(() => expect(screen.getByText('Ana Admin')).toBeInTheDocument());
    await abrir();
    preencher('assistente');
    // O fundo (overlay) é irmão do diálogo no portal do Radix; não tem papel acessível.
    const fundo = dialogo().previousElementSibling as HTMLElement;
    await new Promise((r) => setTimeout(r, 0));
    fireEvent.pointerDown(fundo);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(postUsers()).toBeUndefined();
  });

  test('erro da API some quando um novo Criar falha na validação do formulário', async () => {
    renderIt();
    await waitFor(() => expect(screen.getByText('Ana Admin')).toBeInTheDocument());
    vi.mocked(global.fetch).mockImplementationOnce(() => Promise.resolve(okJson({ detail: 'login ja existe' }, 409)));
    await abrir();
    preencher('assistente');
    criar();
    expect(await noModal().findByText('login ja existe')).toBeInTheDocument();
    fireEvent.change(noModal().getByLabelText(/^login/i), { target: { value: '' } });
    criar();
    expect(await noModal().findByText('Login: campo obrigatório.')).toBeInTheDocument();
    expect(noModal().queryByText('login ja existe')).not.toBeInTheDocument();
    const posts = (global.fetch as any).mock.calls.filter(([u, i]: any[]) => String(u) === '/users' && i?.method === 'POST');
    expect(posts).toHaveLength(1);
  });

  test('campos obrigatórios vazios mostram erro inline e não enviam', async () => {
    renderIt();
    await waitFor(() => expect(screen.getByText('Ana Admin')).toBeInTheDocument());
    await abrir();
    criar();
    expect(await noModal().findByText('Login: campo obrigatório.')).toBeInTheDocument();
    expect(noModal().getByText('Nome: campo obrigatório.')).toBeInTheDocument();
    expect(noModal().getByText('Senha: campo obrigatório.')).toBeInTheDocument();
    expect(postUsers()).toBeUndefined();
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

  test('Limpar filtros fica visível e habilitado mesmo sem filtro', async () => {
    renderIt();
    await waitFor(() => expect(within(tabela()).getByText('Ana Admin')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Limpar filtros' })).toBeEnabled();
  });

  test('Limpar filtros esvazia o campo, mostra todos os usuários e tira busca e page da URL', async () => {
    renderAfterHome('/admin/usuarios?busca=bob&page=2');
    await waitFor(() => expect(screen.getByLabelText('Filtrar usuários')).toHaveValue('bob'));
    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }));
    expect(screen.getByLabelText('Filtrar usuários')).toHaveValue('');
    expect(await within(tabela()).findByText('Ana Admin')).toBeInTheDocument();
    expect(within(tabela()).getByText('Bob Adv')).toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/admin\/usuarios$/);
  });

  test('Limpar filtros troca a entrada do histórico: Voltar sai da lista', async () => {
    renderAfterHome('/admin/usuarios?busca=bob');
    await waitFor(() => expect(within(tabela()).getByText('Bob Adv')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(/^\/admin\/usuarios$/));
    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(await screen.findByText('inicio-page')).toBeInTheDocument();
  });

  test('Enter em Filtrar usuários não envia POST /users', async () => {
    renderIt();
    await waitFor(() => expect(within(tabela()).getByText('Bob Adv')).toBeInTheDocument());
    const filtro = screen.getByLabelText('Filtrar usuários');
    fireEvent.change(filtro, { target: { value: 'bob' } });
    fireEvent.keyDown(filtro, { key: 'Enter', code: 'Enter' });
    fireEvent.keyPress(filtro, { key: 'Enter', code: 'Enter', charCode: 13 });
    fireEvent.submit(filtro);
    await new Promise((r) => setTimeout(r, 0));
    expect(postUsers()).toBeUndefined();
    expect(within(tabela()).getByText('Bob Adv')).toBeInTheDocument();

    // Controle: o cadastro, feito pelo modal, envia exatamente o que foi preenchido.
    await abrir();
    preencher('assistente');
    criar();
    await waitFor(() => expect(postUsers()).toBeTruthy());
    expect(JSON.parse(postUsers()[1].body)).toEqual({
      login: 'caio', nome: 'Caio Novo', role: 'assistente', password: SENHA, escritorio_id: 'esc-a',
    });
  });

  test('nota no modal nomeia o escritório atual', async () => {
    renderIt();
    await abrir();
    expect(noModal().getByText(/^O usuário será vinculado/)).toHaveTextContent('O usuário será vinculado ao escritório Escritório A.');
  });

  test('sem o nome do escritório, a nota e o aviso dizem "ao escritório ativo"', async () => {
    withOffice(ESCRITORIO_A);
    vi.mocked(useCurrentOffice).mockReturnValue({ ...useCurrentOffice(), currentOffice: null });
    renderIt();
    await abrir();
    expect(noModal().getByText('O usuário será vinculado ao escritório ativo.')).toBeInTheDocument();
    preencher('assistente');
    criar();
    expect(await within(notifications()).findByText('Usuário criado e vinculado ao escritório ativo.')).toBeInTheDocument();
    expect(JSON.parse(postUsers()[1].body)).toHaveProperty('escritorio_id', 'esc-a');
  });

  test('sem escritório ativo, Novo Usuário fica desabilitado e a nota da página é a descrição dele', async () => {
    withOffice(null);
    renderIt();
    const botao = await screen.findByRole('button', { name: 'Novo Usuário' });
    expect(botao).toBeDisabled();
    expect(botao).toHaveAccessibleDescription(
      'Sem escritório ativo: vincule-se a um escritório para gerenciar vínculos.');
    fireEvent.click(botao);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('com escritório ativo, Novo Usuário fica habilitado e sem descrição', async () => {
    renderIt();
    const botao = await screen.findByRole('button', { name: 'Novo Usuário' });
    expect(botao).toBeEnabled();
    expect(botao).not.toHaveAccessibleDescription();
  });

  test('advogado exige OAB nº e UF da OAB: vazios mostram erro inline e não enviam', async () => {
    renderIt();
    await waitFor(() => expect(screen.getByText('Ana Admin')).toBeInTheDocument());
    await abrir();
    preencher('advogado');
    criar();
    expect(await noModal().findByText('OAB nº: campo obrigatório.')).toBeInTheDocument();
    expect(noModal().getByText('UF da OAB: campo obrigatório.')).toBeInTheDocument();
    expect(postUsers()).toBeUndefined();
  });

  test('advogado com OAB envia escritório atual, oab_numero e oab_uf', async () => {
    renderIt();
    await waitFor(() => expect(screen.getByText('Ana Admin')).toBeInTheDocument());
    await abrir();
    preencher('advogado');
    fireEvent.change(noModal().getByLabelText(/^OAB nº/), { target: { value: '123456' } });
    fireEvent.change(noModal().getByLabelText(/^UF da OAB/), { target: { value: 'SP' } });
    criar();
    await waitFor(() => expect(postUsers()).toBeTruthy());
    expect(JSON.parse(postUsers()[1].body)).toEqual({
      login: 'caio', nome: 'Caio Novo', role: 'advogado', password: SENHA,
      escritorio_id: 'esc-a', oab_numero: '123456', oab_uf: 'SP',
    });
    expect(await within(notifications()).findByText('Usuário criado e vinculado a Escritório A.')).toBeInTheDocument();
  });

  test('trocar advogado por assistente esconde os campos de OAB e não os envia', async () => {
    renderIt();
    await waitFor(() => expect(screen.getByText('Ana Admin')).toBeInTheDocument());
    await abrir();
    preencher('advogado');
    fireEvent.change(noModal().getByLabelText(/^OAB nº/), { target: { value: '123456' } });
    fireEvent.change(noModal().getByLabelText(/^papel/i), { target: { value: 'assistente' } });
    expect(screen.queryByLabelText(/^OAB nº/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/^UF da OAB/)).not.toBeInTheDocument();
    criar();
    await waitFor(() => expect(postUsers()).toBeTruthy());
    const body = JSON.parse(postUsers()[1].body);
    expect(body).not.toHaveProperty('oab_numero');
    expect(body).not.toHaveProperty('oab_uf');
  });

  test('Papel oferece só Advogado e Assistente', async () => {
    renderIt();
    await abrir();
    const papel = noModal().getByLabelText(/^papel/i);
    expect(within(papel).getAllByRole('option').map((o) => o.textContent)).toEqual(['Advogado', 'Assistente']);
    expect(papel).toHaveValue('advogado');
    expect(noModal().queryByText(/Administradores não recebem vínculo/)).not.toBeInTheDocument();
  });

  test.each([
    [409, { detail: 'login ja existe' }, 'login ja existe'],
    [422, { detail: 'vinculo com papel advogado exige oab preenchida' }, 'vinculo com papel advogado exige oab preenchida'],
    [404, { detail: 'escritorio nao encontrado' }, 'escritorio nao encontrado'],
    [422, { detail: ['senha deve ter ao menos 10 caracteres', 'senha deve conter ao menos 1 símbolo'] },
      'senha deve ter ao menos 10 caracteres; senha deve conter ao menos 1 símbolo'],
    [422, { detail: [{ loc: ['body', 'login'], msg: 'login inválido' }] }, 'login inválido'],
  ])('erro %i da API ao criar → mensagem dentro do modal, valores mantidos', async (status, body, mensagem) => {
    renderIt();
    await waitFor(() => expect(screen.getByText('Ana Admin')).toBeInTheDocument());
    vi.mocked(global.fetch).mockImplementationOnce(() => Promise.resolve(okJson(body, status)));
    await abrir();
    preencher('assistente');
    criar();
    expect(await noModal().findByRole('alert')).toHaveTextContent(mensagem);
    expect(within(notifications()).queryByText(mensagem)).not.toBeInTheDocument();
    expect(noModal().getByLabelText(/^login/i)).toHaveValue('caio');
    expect(noModal().getByLabelText(/^nome/i)).toHaveValue('Caio Novo');
    expect(noModal().getByLabelText(/^papel/i)).toHaveValue('assistente');
    expect(noModal().getByLabelText(/^senha/i)).toHaveValue(SENHA);
  });

  test('abrir o modal mostra as quatro regras da política de senha, todas pendentes', async () => {
    renderIt();
    await abrir();
    const itens = within(checklist()).getAllByRole('listitem');
    expect(itens).toHaveLength(4);
    for (const texto of REGRAS) {
      expect(regra(texto)).toBeTruthy();
      expect(estado(texto)).toBe('não atendido');
    }
  });

  test('digitar a senha marca cada regra como atendida e apagar volta a pendente', async () => {
    renderIt();
    await abrir();
    digitarSenha('abc');
    expect(REGRAS.map(estado)).toEqual(['não atendido', 'não atendido', 'não atendido', 'não atendido']);
    digitarSenha('abc1');
    expect(estado('Ao menos 1 número')).toBe('atendido');
    digitarSenha('abc1!');
    expect(estado('Ao menos 1 símbolo')).toBe('atendido');
    digitarSenha('Abc1!');
    expect(estado('Ao menos 1 letra maiúscula')).toBe('atendido');
    expect(estado('Ao menos 10 caracteres')).toBe('não atendido');
    digitarSenha('Abc1!abcde');
    expect(REGRAS.map(estado)).toEqual(['atendido', 'atendido', 'atendido', 'atendido']);
    digitarSenha('Abc1!abcd');
    expect(estado('Ao menos 10 caracteres')).toBe('não atendido');
    digitarSenha('abc!abcde');
    expect(estado('Ao menos 1 número')).toBe('não atendido');
    expect(estado('Ao menos 1 letra maiúscula')).toBe('não atendido');
  });

  test('espaço conta como símbolo e maiúscula acentuada conta como maiúscula', async () => {
    renderIt();
    await abrir();
    digitarSenha('abc def');
    expect(estado('Ao menos 1 símbolo')).toBe('atendido');
    digitarSenha('ção1');
    expect(estado('Ao menos 1 símbolo')).toBe('não atendido');
    expect(estado('Ao menos 1 letra maiúscula')).toBe('não atendido');
    digitarSenha('Éção1');
    expect(estado('Ao menos 1 letra maiúscula')).toBe('atendido');
  });

  test('criar com regra não atendida não envia, mostra o erro no campo e marca as regras em erro', async () => {
    renderIt();
    await waitFor(() => expect(screen.getByText('Ana Admin')).toBeInTheDocument());
    await abrir();
    preencher('assistente');
    digitarSenha('secreta123');
    criar();
    expect(await noModal().findByText('Senha não atende à política de senha.')).toBeInTheDocument();
    expect(noModal().getByLabelText(/^senha/i)).toHaveAttribute('aria-invalid', 'true');
    expect(postUsers()).toBeUndefined();
    expect(regra('Ao menos 1 símbolo')).toHaveClass('text-error');
    expect(regra('Ao menos 1 letra maiúscula')).toHaveClass('text-error');
    expect(regra('Ao menos 10 caracteres')).toHaveClass('text-success');
    expect(regra('Ao menos 1 número')).toHaveClass('text-success');
    expect(estado('Ao menos 1 símbolo')).toBe('não atendido');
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

  describe('vínculos do escritório atual', () => {
    const SEM_ESCRITORIO = 'Sem escritório ativo: vincule-se a um escritório para gerenciar vínculos.';

    test('a coluna mostra papel e desde quando, ou "Sem vínculo", e a nota nomeia o escritório', async () => {
      renderIt();
      const bob = await linha('Bob Adv');
      expect(await within(bob).findByText('Assistente')).toBeInTheDocument();
      expect(within(bob).getByText('desde 02/01/2023')).toBeInTheDocument();
      expect(within(bob).getByText('advogado')).toBeInTheDocument(); // "Papel" continua o do usuário
      const ana = await linha('Ana Admin');
      expect(within(ana).getByText('Sem vínculo')).toBeInTheDocument();
      expect(within(tabela()).getByRole('columnheader', { name: 'Neste escritório' })).toBeInTheDocument();
      expect(screen.getByText(/^Os vínculos são do escritório/)).toHaveTextContent('Os vínculos são do escritório Escritório A.');
      expect(pedidosDeVinculos()).toEqual(['GET /vinculos/escritorio/esc-a']);
    });

    test('a coluna e a nota acompanham a troca de escritório', async () => {
      vinculosNoServidor = [VINCULO_BOB, { ...VINCULO_BOB, vinculo_id: 'vin-ana', user_id: 'uuid-ana', escritorio_id: 'esc-b', role: 'advogado' }];
      const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      const tela = () => (
        <QueryClientProvider client={client}><ToastProvider><ConfirmProvider>
          <MemoryRouter><AdminUsuarios /></MemoryRouter>
        </ConfirmProvider></ToastProvider></QueryClientProvider>
      );
      const { rerender } = render(tela());
      expect(await within(await linha('Bob Adv')).findByText('Assistente')).toBeInTheDocument();

      withOffice(ESCRITORIO_B);
      rerender(tela());
      expect(await within(await linha('Ana Admin')).findByText('Advogado')).toBeInTheDocument();
      expect(within(await linha('Bob Adv')).getByText('Sem vínculo')).toBeInTheDocument();
      expect(screen.getByText(/^Os vínculos são do escritório/)).toHaveTextContent('Escritório B');
    });

    test('enquanto os vínculos carregam, nenhuma linha oferece Vincular ou Remover', async () => {
      let liberar!: () => void;
      responderVinculos = () => new Promise((res) => { liberar = () => res(okJson({ status: 'listado', vinculos: [VINCULO_BOB] })); });
      renderIt();
      const bob = await linha('Bob Adv');
      expect(within(bob).getByText('Carregando…')).toBeInTheDocument();
      expect(within(bob).getByRole('button', { name: 'Desativar' })).toBeEnabled();
      expect(screen.queryByRole('button', { name: 'Vincular' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Remover vínculo' })).not.toBeInTheDocument();
      expect(screen.queryByText('Sem vínculo', { selector: 'td *' })).not.toBeInTheDocument();
      liberar();
      expect(await within(bob).findByRole('button', { name: 'Remover vínculo' })).toBeInTheDocument();
      expect(within(await linha('Ana Admin')).getByRole('button', { name: 'Vincular' })).toBeInTheDocument();
    });

    test('se os vínculos falham, um alerta avisa, a coluna mostra "—" e as outras ações funcionam', async () => {
      responderVinculos = () => Promise.resolve(okJson({ detail: 'escritorio nao encontrado' }, 404));
      renderIt();
      expect(await screen.findByRole('alert')).toHaveTextContent('Erro ao carregar vínculos.');
      expect(tabela()).not.toContainElement(screen.getByRole('alert'));
      const bob = await linha('Bob Adv');
      expect(within(bob).getByText('—')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Vincular' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Remover vínculo' })).not.toBeInTheDocument();
      fireEvent.click(within(bob).getByRole('button', { name: 'Resetar senha' }));
      expect(await screen.findByText('TEMP123')).toBeInTheDocument();
    });

    test('sem escritório atual não pede os vínculos, a nota explica e a coluna mostra "—"', async () => {
      withOffice(null);
      renderIt();
      const bob = await linha('Bob Adv');
      expect(within(bob).getByText('—')).toBeInTheDocument();
      expect(screen.getByText(SEM_ESCRITORIO)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Vincular' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Remover vínculo' })).not.toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(pedidosDeVinculos()).toEqual([]);
    });

    describe('filtro "Neste escritório"', () => {
      const CLEO = { user_id: 'uuid-cleo', login: 'cleo', nome: 'Cleo Lima', role: 'advogado', ativo: true };
      const VINCULO_CLEO = { ...VINCULO_BOB, vinculo_id: 'vin-cleo', user_id: 'uuid-cleo', role: 'advogado' };
      const filtro = () => screen.getByLabelText('Neste escritório');
      const escolher = (opcao: string) => {
        const { value } = within(filtro()).getByRole('option', { name: opcao }) as HTMLOptionElement;
        fireEvent.change(filtro(), { target: { value } });
      };
      const location = () => screen.getByTestId('location').textContent;

      beforeEach(() => {
        vinculosNoServidor = [VINCULO_BOB, VINCULO_CLEO];
        const base = vi.mocked(global.fetch).getMockImplementation()!;
        vi.mocked(global.fetch).mockImplementation((input: any, init?: any) =>
          String(input) === '/users' && !init?.method ? Promise.resolve(okJson({ users: [...USERS, CLEO] })) : base(input, init));
      });

      test.each([
        ['Vinculados', 'vinculados', ['Bob Adv', 'Cleo Lima']],
        ['Advogado', 'advogado', ['Cleo Lima']],
        ['Assistente', 'assistente', ['Bob Adv']],
        ['Sem vínculo', 'sem', ['Ana Admin']],
      ])('%s fica no endereço como %s, troca a entrada do histórico e Todos o desfaz', async (opcao, valor, esperados) => {
        renderAfterHome('/admin/usuarios');
        await within(await linha('Bob Adv')).findByText('Assistente');
        expect(filtro()).toHaveDisplayValue('Todos');
        escolher(opcao);
        await waitFor(() => expect(nomes()).toEqual(esperados));
        expect(location()).toBe(`/admin/usuarios?vinculo=${valor}`);
        escolher('Todos');
        await waitFor(() => expect(nomes()).toEqual(['Ana Admin', 'Bob Adv', 'Cleo Lima']));
        expect(location()).toBe('/admin/usuarios');
        fireEvent.click(screen.getByRole('button', { name: 'Voltar' }));
        expect(await screen.findByText('inicio-page')).toBeInTheDocument();
      });

      test('Sem vínculo mostra quem é de outro escritório meu e não está no ativo', async () => {
        // Cleo está na lista por ter Vínculo em outro Escritório do admin, não no ativo.
        vinculosNoServidor = [VINCULO_BOB, { ...VINCULO_CLEO, escritorio_id: 'esc-b' }];
        renderIt('/admin/usuarios?vinculo=sem');
        await waitFor(() => expect(nomes()).toEqual(['Ana Admin', 'Cleo Lima']));
        const cleo = await linha('Cleo Lima');
        expect(within(cleo).getByText('Sem vínculo')).toBeInTheDocument();
        expect(within(cleo).getByRole('button', { name: 'Vincular' })).toBeInTheDocument();
      });

      test('combina com a busca, e Limpar filtros esvazia os dois', async () => {
        renderIt('/admin/usuarios?vinculo=vinculados&busca=cleo&page=2');
        fireEvent.change(screen.getByLabelText('Filtrar usuários'), { target: { value: 'b' } });
        await waitFor(() => expect(nomes()).toEqual(['Bob Adv']));
        expect(filtro()).toHaveDisplayValue('Vinculados');
        expect(new URLSearchParams(location()!.split('?')[1]).get('vinculo')).toBe('vinculados');
        fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }));
        await waitFor(() => expect(nomes()).toEqual(['Ana Admin', 'Bob Adv', 'Cleo Lima']));
        expect(filtro()).toHaveDisplayValue('Todos');
        expect(screen.getByLabelText('Filtrar usuários')).toHaveValue('');
        expect(location()).toBe('/admin/usuarios');
      });

      test('valor desconhecido no endereço não filtra', async () => {
        renderIt('/admin/usuarios?vinculo=xyz');
        await linha('Bob Adv');
        expect(nomes()).toHaveLength(3);
        expect(filtro()).toHaveDisplayValue('Todos');
      });

      test('ativo enquanto os vínculos carregam: a tabela mostra o carregamento, não linhas nem lista vazia', async () => {
        let liberar!: () => void;
        responderVinculos = () => new Promise((res) => { liberar = () => res(okJson({ vinculos: vinculosNoServidor })); });
        renderIt('/admin/usuarios?vinculo=sem');
        await act(() => new Promise((r) => { setTimeout(r, 20); })); // os usuários já chegaram
        expect(tabela()).toHaveAttribute('aria-busy', 'true');
        expect(within(tabela()).queryByText('Ana Admin')).not.toBeInTheDocument();
        expect(screen.queryByText('Nenhum usuário encontrado.')).not.toBeInTheDocument();
        liberar();
        await waitFor(() => expect(nomes()).toEqual(['Ana Admin']));
      });

      test('ativo quando os vínculos falham: a tabela mostra o erro no lugar das linhas', async () => {
        responderVinculos = () => Promise.resolve(okJson({ detail: 'escritorio nao encontrado' }, 404));
        renderIt('/admin/usuarios?vinculo=sem');
        expect(await within(tabela()).findByRole('alert')).toHaveTextContent('escritorio nao encontrado');
        expect(within(tabela()).queryByText('Ana Admin')).not.toBeInTheDocument();
        escolher('Todos');
        expect(await linha('Ana Admin')).toBeInTheDocument();
      });

      test('sem escritório atual fica desabilitado e é ignorado', async () => {
        withOffice(null);
        renderIt('/admin/usuarios?vinculo=vinculados');
        await linha('Ana Admin');
        expect(nomes()).toHaveLength(3);
        expect(filtro()).toBeDisabled();
        expect(filtro()).toHaveDisplayValue('Todos');
      });
    });

    describe('Vincular', () => {
      const dialogoVincular = () => screen.getByRole('dialog', { name: 'Vincular usuário' });
      const papel = () => within(dialogoVincular()).getByLabelText(/^Papel/);
      const confirmar = () => fireEvent.click(within(dialogoVincular()).getByRole('button', { name: /^Vincul/ }));
      const abrirVincular = async (nome: string) => {
        fireEvent.click(await within(await linha(nome)).findByRole('button', { name: 'Vincular' }));
      };
      const posts = () => (global.fetch as any).mock.calls.filter(([u, i]: any[]) => String(u) === '/vinculos' && i?.method === 'POST');
      /** A próxima chamada a POST /vinculos recebe esta resposta. */
      const recusar = (status: number, detail: string) => {
        const base = vi.mocked(global.fetch).getMockImplementation()!;
        let usada = false;
        vi.mocked(global.fetch).mockImplementation((input: any, init?: any) => {
          if (usada || String(input) !== '/vinculos') return base(input, init);
          usada = true;
          return Promise.resolve(okJson({ detail }, status));
        });
      };

      test.each([
        ['advogado', 'advogado'],
        ['assistente', 'assistente'],
        ['admin', 'advogado'],
      ])('usuário %s: o diálogo nomeia usuário e escritório e traz o papel %s', async (role, esperado) => {
        vinculosNoServidor = [];
        const base = vi.mocked(global.fetch).getMockImplementation()!;
        vi.mocked(global.fetch).mockImplementation((input: any, init?: any) =>
          String(input) === '/users' ? Promise.resolve(okJson({ users: [{ ...USERS[1], role }] })) : base(input, init));
        renderIt();
        await abrirVincular('Bob Adv');
        expect(within(dialogoVincular()).getByText(/será vinculado/)).toHaveTextContent('Bob Adv (bob) será vinculado ao escritório Escritório A.');
        expect(papel()).toHaveValue(esperado);
        expect(within(papel()).getAllByRole('option').map((o) => o.textContent)).toEqual(['Advogado', 'Assistente']);
      });

      test('envia usuário, escritório e papel; fecha, avisa e atualiza a linha', async () => {
        renderIt();
        await abrirVincular('Ana Admin');
        fireEvent.change(papel(), { target: { value: 'assistente' } });
        confirmar();
        expect(await within(notifications()).findByText('Vínculo criado.')).toBeInTheDocument();
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(posts()).toHaveLength(1);
        expect(JSON.parse(posts()[0][1].body)).toEqual({ user_id: 'uuid-ana', escritorio_id: 'esc-a', role: 'assistente' });
        const ana = await linha('Ana Admin');
        expect(await within(ana).findByText('Assistente')).toBeInTheDocument();
        expect(within(ana).getByText('desde 02/12/2026')).toBeInTheDocument();
        expect(within(ana).getByRole('button', { name: 'Remover vínculo' })).toBeInTheDocument();
        await waitFor(() => expect(pedidosDeVinculos().filter((p: string) => p.startsWith('GET'))).toHaveLength(2));
      });

      test.each([
        [422, 'vinculo com papel advogado exige oab preenchida'],
        [409, 'vinculo ja existe'],
        [404, 'usuario nao encontrado'],
      ])('recusa %i aparece no diálogo e a próxima tentativa a apaga', async (status, detail) => {
        renderIt();
        await abrirVincular('Ana Admin');
        recusar(status, detail);
        confirmar();
        expect(await within(dialogoVincular()).findByRole('alert')).toHaveTextContent(detail);
        expect(within(notifications()).queryByText(detail)).not.toBeInTheDocument();
        let liberar!: (r: Response) => void;
        vi.mocked(global.fetch).mockImplementationOnce(() => new Promise((res) => { liberar = res; }));
        fireEvent.change(papel(), { target: { value: 'assistente' } });
        confirmar();
        await waitFor(() => expect(within(dialogoVincular()).queryByRole('alert')).not.toBeInTheDocument());
        // Enquanto salva, o diálogo não fecha nem envia de novo.
        expect(within(dialogoVincular()).getByRole('button', { name: 'Vinculando…' })).toBeDisabled();
        expect(within(dialogoVincular()).getByRole('button', { name: 'Cancelar' })).toBeDisabled();
        liberar(okJson({ vinculo: { ...VINCULO_BOB, vinculo_id: 'v', user_id: 'uuid-ana' } }, 201));
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      });

      test('Cancelar fecha sem enviar', async () => {
        renderIt();
        await abrirVincular('Ana Admin');
        fireEvent.click(within(dialogoVincular()).getByRole('button', { name: 'Cancelar' }));
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(posts()).toHaveLength(0);
      });
    });

    describe('Remover vínculo', () => {
      const deletes = () => pedidosDeVinculos().filter((p: string) => p.startsWith('DELETE'));
      const pedirRemocao = async () => {
        fireEvent.click(await within(await linha('Bob Adv')).findByRole('button', { name: 'Remover vínculo' }));
        return screen.findByRole('alertdialog', { name: 'Remover vínculo?' });
      };

      test('a confirmação nomeia usuário e escritório; confirmada, remove, avisa e atualiza a linha', async () => {
        renderIt();
        const dlg = await pedirRemocao();
        expect(dlg).toHaveTextContent('Bob Adv (bob) perderá o acesso ao escritório Escritório A.');
        expect(deletes()).toEqual([]);
        fireEvent.click(within(dlg).getByRole('button', { name: 'Remover' }));
        expect(await within(notifications()).findByText('Vínculo removido.')).toBeInTheDocument();
        expect(deletes()).toEqual(['DELETE /vinculos/vin-bob']);
        const bob = await linha('Bob Adv');
        expect(await within(bob).findByText('Sem vínculo')).toBeInTheDocument();
        expect(within(bob).getByRole('button', { name: 'Vincular' })).toBeInTheDocument();
      });

      test('usuário que só resta em escritórios de outros admins sai da lista', async () => {
        const base = vi.mocked(global.fetch).getMockImplementation()!;
        vi.mocked(global.fetch).mockImplementation((input: any, init?: any) =>
          String(input) === '/users' && vinculosNoServidor.length === 0
            ? Promise.resolve(okJson({ users: USERS.filter((u) => u.login !== 'bob') }))
            : base(input, init));
        renderIt();
        fireEvent.click(within(await pedirRemocao()).getByRole('button', { name: 'Remover' }));
        await waitFor(() => expect(nomes()).toEqual(['Ana Admin']));
      });

      test('cancelada, não envia nada', async () => {
        renderIt();
        fireEvent.click(within(await pedirRemocao()).getByRole('button', { name: 'Cancelar' }));
        await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
        expect(deletes()).toEqual([]);
        expect(within(await linha('Bob Adv')).getByText('Assistente')).toBeInTheDocument();
      });

      test.each([
        [404, 'vinculo nao encontrado'],
        [409, 'ultimo vinculo do usuario; desative o usuario'],
      ])('recusa %i da API aparece como aviso e a linha continua vinculada', async (status, detail) => {
        renderIt();
        const dlg = await pedirRemocao();
        vi.mocked(global.fetch).mockImplementationOnce(() => Promise.resolve(okJson({ detail }, status)));
        fireEvent.click(within(dlg).getByRole('button', { name: 'Remover' }));
        expect(await within(notifications()).findByText(detail)).toBeInTheDocument();
        expect(within(await linha('Bob Adv')).getByText('Assistente')).toBeInTheDocument();
      });
    });

    test('usuário criado em "Novo Usuário" aparece já vinculado', async () => {
      renderIt();
      await within(await linha('Bob Adv')).findByText('Assistente');
      const base = vi.mocked(global.fetch).getMockImplementation()!;
      vi.mocked(global.fetch).mockImplementation((input: any, init?: any) => {
        if (String(input) === '/users' && init?.method === 'POST') {
          vinculosNoServidor = [...vinculosNoServidor, { ...VINCULO_BOB, vinculo_id: 'vin-novo', user_id: 'uuid-novo' }];
        } else if (String(input) === '/users' && postUsers()) {
          return Promise.resolve(okJson({ users: [...USERS, { user_id: 'uuid-novo', login: 'caio', nome: 'Caio Novo', role: 'assistente', ativo: true }] }));
        }
        return base(input, init);
      });
      // A recarga dos vínculos demora: mesmo assim a linha nova nunca diz "Sem vínculo".
      let liberar!: () => void;
      responderVinculos = () => new Promise((res) => { liberar = () => res(okJson({ vinculos: vinculosNoServidor })); });
      await abrir();
      preencher('assistente');
      criar();
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      const caio = await linha('Caio Novo');
      expect(within(caio).getByText('Assistente')).toBeInTheDocument();
      liberar();
      expect(await within(caio).findByText('desde 02/01/2023')).toBeInTheDocument();
    });
  });
});
