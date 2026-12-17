import React from 'react';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { vi, beforeEach } from 'vitest';
import { MemoryRouter, Routes, Route, useLocation, useNavigate } from 'react-router-dom';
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
  switching: false, setCurrentOffice: () => {}, refresh: async () => {},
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
        <MemoryRouter initialEntries={['/inicio', url]} initialIndex={1}>
          <Routes>
            <Route path="/inicio" element={<div>inicio-page</div>} />
            <Route path="/admin/usuarios" element={<><AdminUsuarios /><LocationProbe /><Back /></>} />
          </Routes>
        </MemoryRouter>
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
    expect(noModal().getByText('O usuário será vinculado ao escritório Escritório A.')).toBeInTheDocument();
  });

  test('sem escritório atual a nota avisa que o usuário será criado sem vínculo', async () => {
    withOffice(null);
    renderIt();
    await abrir();
    expect(noModal().getByText('Sem escritório ativo: o usuário será criado sem vínculo.')).toBeInTheDocument();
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

  test('admin é criado sem escritorio_id e a nota diz que administradores não recebem vínculo', async () => {
    renderIt();
    await waitFor(() => expect(screen.getByText('Ana Admin')).toBeInTheDocument());
    await abrir();
    preencher('admin');
    expect(noModal().getByText(/Administradores não recebem vínculo\./)).toBeInTheDocument();
    criar();
    await waitFor(() => expect(postUsers()).toBeTruthy());
    expect(JSON.parse(postUsers()[1].body)).toEqual({ login: 'caio', nome: 'Caio Novo', role: 'admin', password: SENHA });
    expect(await within(notifications()).findByText('Usuário criado.')).toBeInTheDocument();
  });

  test('sem escritório atual o assistente é criado sem escritorio_id', async () => {
    withOffice(null);
    renderIt();
    await waitFor(() => expect(screen.getByText('Ana Admin')).toBeInTheDocument());
    await abrir();
    preencher('assistente');
    criar();
    await waitFor(() => expect(postUsers()).toBeTruthy());
    expect(JSON.parse(postUsers()[1].body)).not.toHaveProperty('escritorio_id');
    expect(await within(notifications()).findByText('Usuário criado.')).toBeInTheDocument();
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
});
