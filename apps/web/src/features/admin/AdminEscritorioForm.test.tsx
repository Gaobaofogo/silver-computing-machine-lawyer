import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { vi } from 'vitest';
import { AdminEscritorioForm } from './AdminEscritorioForm';
import { ToastProvider } from '../../ui/Toast';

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
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async () => okJson({ users: [] }, 200)));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renderiza só os campos do Escritório (sem CEP), com nomes vindos dos rótulos', () => {
    renderForm();
    expect(screen.getByRole('textbox', { name: 'Razão Social' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Nome Fantasia' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'CNPJ' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Endereço' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Telefone' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'E-mail' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Responsável' })).toBeInTheDocument();
    expect(screen.queryByLabelText(/CEP/i)).not.toBeInTheDocument();
    // 6 campos de cadastro + 9 textos dos relatórios
    expect(screen.getAllByRole('textbox')).toHaveLength(15);
  });

  it('agrupa os textos dos relatórios por documento, cada um com dica de onde imprime', () => {
    renderForm();
    const grupos: [string, string[]][] = [
      ['Declaração de Hipossuficiência', ['Declaração de Hipossuficiência']],
      ['Procuração', ['Outorgado']],
      ['Contrato', ['Contratado', 'Atividade', 'Das Despesas', 'Atos Processuais', 'Honorários', 'Duração e Rescisão', 'Foro']],
    ];
    for (const [grupo, campos] of grupos) {
      const fieldset = screen.getByRole('group', { name: grupo });
      for (const campo of campos) {
        const textarea = within(fieldset).getByRole('textbox', { name: campo });
        expect(textarea.tagName).toBe('TEXTAREA');
        expect(textarea).not.toHaveAttribute('maxlength');
        expect(textarea).toHaveAccessibleDescription(/vazio.*seção vazia/i);
      }
    }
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
    const fetchMock = vi.fn(async () => okJson({ users: [] }, 200));
    vi.stubGlobal('fetch', fetchMock);

    renderForm();
    fireEvent.change(screen.getByLabelText(/CNPJ/i), { target: { value: 'INVALIDCNPJ' } });
    fireEvent.submit(screen.getByRole('button', { name: /Salvar/i }));
    expect(await screen.findByText('CNPJ: campo obrigatório.')).toBeInTheDocument();
    expect((fetchMock.mock.calls as unknown as [string, RequestInit?][]).some(([, init]) => init?.method === 'POST')).toBe(false);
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
  declaracao_hipossuficiencia: 'Declaro que não posso pagar.',
  outorgado: 'Dr. Fulano, OAB/RN 123.',
  contratado: 'Silva Advocacia, CNPJ 11.222.333/0001-81.',
  atividade: 'O advogado atuará.',
  das_despesas: 'O cliente paga as despesas.',
  atos_processuais: 'O advogado gere o processo.',
  honorarios: 'Intro:\nValor: R$',
  duracao_e_rescisao: 'Vale até o fim.',
  foro: 'Comarca de Natal.',
  created_at: null,
  updated_at: null,
};

const USERS = {
  users: [
    { user_id: ESCRITORIO.responsavel_id, login: 'ana', nome: 'Ana Silva', role: 'admin', ativo: true, oab_numero: null, oab_uf: null },
    { user_id: 'u-2', login: 'bruno', nome: 'Bruno Inativo', role: 'admin', ativo: false, oab_numero: null, oab_uf: null },
    { user_id: 'u-3', login: 'carla', nome: 'Carla Advogada', role: 'advogado', ativo: true, oab_numero: null, oab_uf: null },
    { user_id: 'u-4', login: 'davi', nome: 'Davi Assistente', role: 'assistente', ativo: true, oab_numero: null, oab_uf: null },
  ],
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

  it('mantém o responsável atual no select mesmo que não seja admin', async () => {
    const atual = { ...ESCRITORIO, responsavel_id: 'u-3' };
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      url === '/users' ? okJson(USERS, 200) : okJson({ status: 'consultado', escritorio: atual }, 200)));
    renderEdit();

    const select = await screen.findByRole('combobox', { name: 'Responsável' });
    await waitFor(() => expect(select).toHaveValue('u-3'));
    expect(screen.getByRole('option', { name: 'Carla Advogada (carla)' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Ana Silva (ana)' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Davi Assistente/ })).not.toBeInTheDocument();
  });

  it('preenche o formulário com os valores atuais do Escritório', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      url === '/users' ? okJson(USERS, 200) : okJson({ status: 'consultado', escritorio: ESCRITORIO }, 200)));
    renderEdit();

    expect(await screen.findByDisplayValue('Silva & Associados Ltda')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Silva Advocacia')).toBeInTheDocument();
    expect(screen.getByDisplayValue('11.222.333/0001-81')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Rua das Flores, 100')).toBeInTheDocument();
    expect(screen.getByDisplayValue('(11) 98765-4321')).toBeInTheDocument();
    expect(screen.getByDisplayValue('contato@silva.adv.br')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Responsável' })).toHaveValue(ESCRITORIO.responsavel_id));
  });

  it('carrega os textos dos relatórios nas áreas de texto', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      url === '/users' ? okJson(USERS, 200) : okJson({ status: 'consultado', escritorio: ESCRITORIO }, 200)));
    renderEdit();

    await screen.findByDisplayValue('Silva & Associados Ltda');
    expect(screen.getByRole('textbox', { name: 'Declaração de Hipossuficiência' })).toHaveValue('Declaro que não posso pagar.');
    expect(screen.getByRole('textbox', { name: 'Outorgado' })).toHaveValue('Dr. Fulano, OAB/RN 123.');
    expect(screen.getByRole('textbox', { name: 'Honorários' })).toHaveValue('Intro:\nValor: R$');
    expect(screen.getByRole('textbox', { name: 'Foro' })).toHaveValue('Comarca de Natal.');
  });

  it('envia os nove textos no PUT, com texto em branco como null', async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) =>
      url === '/users'
        ? okJson(USERS, 200)
        : init?.method === 'PUT'
        ? okJson({ status: 'atualizado', escritorio: ESCRITORIO }, 200)
        : okJson({ status: 'consultado', escritorio: { ...ESCRITORIO, contratado: null } }, 200));
    vi.stubGlobal('fetch', fetchMock);
    renderEdit();

    await screen.findByDisplayValue('Silva & Associados Ltda');
    fireEvent.change(screen.getByRole('textbox', { name: 'Foro' }), { target: { value: 'Comarca de Mossoró.\nDuas vias.' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Atividade' }), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: /Salvar/i }));

    await screen.findByRole('heading', { name: 'Lista de Escritórios' });
    const put = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT');
    expect(JSON.parse(String(put?.[1]?.body))).toMatchObject({
      declaracao_hipossuficiencia: 'Declaro que não posso pagar.',
      outorgado: 'Dr. Fulano, OAB/RN 123.',
      contratado: null,
      atividade: null,
      das_despesas: 'O cliente paga as despesas.',
      atos_processuais: 'O advogado gere o processo.',
      honorarios: 'Intro:\nValor: R$',
      duracao_e_rescisao: 'Vale até o fim.',
      foro: 'Comarca de Mossoró.\nDuas vias.',
    });
  });

  it('após salvar com sucesso volta para a lista de Escritórios do admin', async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) =>
      url === '/users'
        ? okJson(USERS, 200)
        : init?.method === 'PUT'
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
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) =>
      url === '/users'
        ? okJson(USERS, 200)
        : init?.method === 'PUT'
        ? okJson({ detail: 'conflito' }, 409)
        : okJson({ status: 'consultado', escritorio: ESCRITORIO }, 200)));
    renderEdit();

    await screen.findByDisplayValue('Silva & Associados Ltda');
    fireEvent.click(screen.getByRole('button', { name: /Salvar/i }));

    expect(await within(notifications()).findByText('Erro na API (409).')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Lista de Escritórios' })).not.toBeInTheDocument();
  });
});

const renderCreate = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter initialEntries={['/admin/escritorios/new']}>
      <Routes>
        <Route path="/admin/escritorios/new" element={<AdminEscritorioForm />} />
        <Route path="/admin/escritorios" element={<h1>Lista de Escritórios</h1>} />
      </Routes>
    </MemoryRouter>
  </QueryClientProvider>,
  { wrapper: ToastProvider },
);

const createFetch = () =>
  vi.fn(async (url: string, init?: RequestInit) =>
    url === '/users'
      ? okJson(USERS, 200)
      : init?.method === 'POST'
      ? okJson({ status: 'criado', escritorio: ESCRITORIO }, 201)
      : okJson({}, 404));

const preencherObrigatorios = () => {
  fireEvent.change(screen.getByLabelText(/Razão Social/i), { target: { value: 'Silva & Associados Ltda' } });
  fireEvent.change(screen.getByLabelText(/Nome Fantasia/i), { target: { value: 'Silva Advocacia' } });
  fireEvent.change(screen.getByLabelText(/CNPJ/i), { target: { value: '11222333000181' } });
  fireEvent.change(screen.getByLabelText(/Endereço/i), { target: { value: 'Rua das Flores, 100' } });
};

describe('AdminEscritorioForm — criação', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lista só admins ativos no select Responsável', async () => {
    vi.stubGlobal('fetch', createFetch());
    renderCreate();

    const select = screen.getByRole('combobox', { name: 'Responsável' });
    expect(await screen.findByRole('option', { name: 'Ana Silva (ana)' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Inativo/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Carla Advogada/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Davi Assistente/ })).not.toBeInTheDocument();
    expect(select).toHaveValue('');
  });

  it('cria o Escritório com responsavel_id e Telefone/E-mail/textos em branco como null', async () => {
    const fetchMock = createFetch();
    vi.stubGlobal('fetch', fetchMock);
    renderCreate();

    await screen.findByRole('option', { name: 'Ana Silva (ana)' });
    preencherObrigatorios();
    fireEvent.change(screen.getByRole('combobox', { name: 'Responsável' }), {
      target: { value: ESCRITORIO.responsavel_id },
    });
    fireEvent.click(screen.getByRole('button', { name: /Salvar/i }));

    expect(await screen.findByRole('heading', { name: 'Lista de Escritórios' })).toBeInTheDocument();
    expect(within(notifications()).getByText('Escritório cadastrado.')).toBeInTheDocument();
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST');
    expect(post?.[0]).toBe('/escritorios');
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({
      razao_social: 'Silva & Associados Ltda',
      nome_fantasia: 'Silva Advocacia',
      cnpj: '11.222.333/0001-81',
      endereco: 'Rua das Flores, 100',
      telefone: null,
      email: null,
      responsavel_id: ESCRITORIO.responsavel_id,
      declaracao_hipossuficiencia: null,
      outorgado: null,
      contratado: null,
      atividade: null,
      das_despesas: null,
      atos_processuais: null,
      honorarios: null,
      duracao_e_rescisao: null,
      foro: null,
    });
  });

  it('sem Responsável não envia e mostra o erro', async () => {
    const fetchMock = createFetch();
    vi.stubGlobal('fetch', fetchMock);
    renderCreate();

    preencherObrigatorios();
    fireEvent.click(screen.getByRole('button', { name: /Salvar/i }));

    expect(await screen.findByText('Responsável: campo obrigatório.')).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
  });

  it('CNPJ inválido mostra o erro no campo', async () => {
    vi.stubGlobal('fetch', createFetch());
    renderCreate();

    fireEvent.change(screen.getByLabelText(/CNPJ/i), { target: { value: '11222333000100' } });
    fireEvent.click(screen.getByRole('button', { name: /Salvar/i }));

    expect(await screen.findByText('CNPJ inválido.')).toBeInTheDocument();
  });
});
