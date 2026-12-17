import React from 'react';
import { render, screen, fireEvent, waitFor, within, cleanup } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { vi } from 'vitest';
import { AdminEscritorioForm } from './AdminEscritorioForm';
import { ToastProvider } from '../../ui/Toast';
import { ConfirmProvider } from '../../ui/useConfirm';

const Providers: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <ToastProvider>
    <ConfirmProvider>{children}</ConfirmProvider>
  </ToastProvider>
);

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
  { wrapper: Providers },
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
    fireEvent.submit(screen.getByRole('button', { name: /^(Salvar|Salvando\.\.\.)$/ }));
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

const novoQueryClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

const renderEdit = (client = novoQueryClient()) => render(
  <QueryClientProvider client={client}>
    <MemoryRouter initialEntries={['/admin/escritorios/esc-1/edit']}>
      <Routes>
        <Route path="/admin/escritorios/:id/edit" element={<AdminEscritorioForm />} />
        <Route path="/admin/escritorios" element={<h1>Lista de Escritórios</h1>} />
      </Routes>
    </MemoryRouter>
  </QueryClientProvider>,
  { wrapper: Providers },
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
    fireEvent.click(screen.getByRole('button', { name: /^(Salvar|Salvando\.\.\.)$/ }));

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
    fireEvent.click(screen.getByRole('button', { name: /^(Salvar|Salvando\.\.\.)$/ }));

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
    fireEvent.click(screen.getByRole('button', { name: /^(Salvar|Salvando\.\.\.)$/ }));

    expect(await within(notifications()).findByText('conflito')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Lista de Escritórios' })).not.toBeInTheDocument();
  });

  const salvarEdicaoFetch = () =>
    vi.fn(async (url: string, init?: RequestInit) =>
      url === '/users'
        ? okJson(USERS, 200)
        : init?.method === 'PUT'
        ? okJson({ status: 'atualizado', escritorio: ESCRITORIO }, 200)
        : okJson({ status: 'consultado', escritorio: ESCRITORIO }, 200));

  it('após salvar atualiza também a lista paginada de Escritórios', async () => {
    vi.stubGlobal('fetch', salvarEdicaoFetch());
    const client = novoQueryClient();
    const invalidar = vi.spyOn(client, 'invalidateQueries');
    renderEdit(client);

    await screen.findByDisplayValue('Silva & Associados Ltda');
    fireEvent.click(screen.getByRole('button', { name: /^(Salvar|Salvando\.\.\.)$/ }));

    expect(await screen.findByRole('heading', { name: 'Lista de Escritórios' })).toBeInTheDocument();
    const chaves = invalidar.mock.calls.map(([filtro]) => filtro?.queryKey);
    expect(chaves).toEqual(expect.arrayContaining([
      ['escritorios'],
      ['entity-list', '/escritorios'],
      ['escritorio', 'esc-1'],
    ]));
  });

  it('falha ao recarregar os dados não impede o aviso nem a volta à lista', async () => {
    vi.stubGlobal('fetch', salvarEdicaoFetch());
    const client = novoQueryClient();
    renderEdit(client);

    await screen.findByDisplayValue('Silva & Associados Ltda');
    vi.spyOn(client, 'invalidateQueries').mockRejectedValue(new Error('falha ao recarregar'));
    fireEvent.click(screen.getByRole('button', { name: /^(Salvar|Salvando\.\.\.)$/ }));

    expect(await screen.findByRole('heading', { name: 'Lista de Escritórios' })).toBeInTheDocument();
    expect(within(notifications()).getByText('Escritório atualizado.')).toBeInTheDocument();
  });
});

const renderCreate = (client = novoQueryClient()) => render(
  <QueryClientProvider client={client}>
    <MemoryRouter initialEntries={['/admin/escritorios/new']}>
      <Routes>
        <Route path="/admin/escritorios/new" element={<AdminEscritorioForm />} />
        <Route path="/admin/escritorios/:id/edit" element={<h1>Edição do Escritório</h1>} />
        <Route path="/admin/escritorios" element={<h1>Lista de Escritórios</h1>} />
      </Routes>
    </MemoryRouter>
  </QueryClientProvider>,
  { wrapper: Providers },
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
    fireEvent.click(screen.getByRole('button', { name: /^(Salvar|Salvando\.\.\.)$/ }));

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
    fireEvent.click(screen.getByRole('button', { name: /^(Salvar|Salvando\.\.\.)$/ }));

    expect(await screen.findByText('Responsável: campo obrigatório.')).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
  });

  it('CNPJ inválido mostra o erro no campo', async () => {
    vi.stubGlobal('fetch', createFetch());
    renderCreate();

    fireEvent.change(screen.getByLabelText(/CNPJ/i), { target: { value: '11222333000100' } });
    fireEvent.click(screen.getByRole('button', { name: /^(Salvar|Salvando\.\.\.)$/ }));

    expect(await screen.findByText('CNPJ inválido.')).toBeInTheDocument();
  });
});

const COM_LOGO = {
  ...ESCRITORIO,
  logo_url: '/escritorios/esc-1/logo',
  updated_at: '2026-12-14T10:00:00+00:00',
};

type FetchCall = [string, RequestInit?];

/** fetch de edição: GET do Escritório devolve `atual`; o resto vem de `logoResposta`. */
const editFetch = (atual: object, logoResposta: (init?: RequestInit) => Response) =>
  vi.fn(async (url: string, init?: RequestInit) =>
    url === '/users'
      ? okJson(USERS, 200)
      : url === '/escritorios/esc-1/logo'
      ? logoResposta(init)
      : okJson({ status: 'consultado', escritorio: atual }, 200));

const escolherArquivo = async (file: File) => {
  const input = await screen.findByLabelText('Enviar logo');
  fireEvent.change(input, { target: { files: [file] } });
};

const png = () => new File([new Uint8Array([137, 80, 78, 71])], 'logo.png', { type: 'image/png' });

describe('AdminEscritorioForm — logo', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('mostra o logo atual pela API, com parâmetro de cache-busting', async () => {
    vi.stubGlobal('fetch', editFetch(COM_LOGO, () => okJson({}, 404)));
    renderEdit();

    const img = await screen.findByRole('img', { name: 'Logo do Escritório' });
    expect(img.getAttribute('src')).toBe(
      `/escritorios/esc-1/logo?v=${encodeURIComponent(COM_LOGO.updated_at)}`,
    );
  });

  it('sem logo não mostra imagem nem o botão de remover', async () => {
    vi.stubGlobal('fetch', editFetch({ ...ESCRITORIO, logo_url: null }, () => okJson({}, 404)));
    renderEdit();

    expect(await screen.findByText('Nenhum logo enviado.')).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'Logo do Escritório' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remover logo' })).not.toBeInTheDocument();
  });

  it('enviar um arquivo faz PUT multipart no endpoint do logo e avisa', async () => {
    const fetchMock = editFetch({ ...ESCRITORIO, logo_url: null }, () =>
      okJson({ status: 'atualizado', escritorio: COM_LOGO }, 200));
    vi.stubGlobal('fetch', fetchMock);
    renderEdit();

    const file = png();
    await escolherArquivo(file);

    expect(await within(notifications()).findByText('Logo atualizado.')).toBeInTheDocument();
    const put = (fetchMock.mock.calls as unknown as FetchCall[]).find(
      ([url, init]) => url === '/escritorios/esc-1/logo' && init?.method === 'PUT',
    );
    const body = put?.[1]?.body;
    expect(body).toBeInstanceOf(FormData);
    expect((body as FormData).get('arquivo')).toBe(file);
  });

  it('erro da API no envio aparece no aviso com a mensagem do servidor', async () => {
    vi.stubGlobal('fetch', editFetch({ ...ESCRITORIO, logo_url: null }, () =>
      okJson({ detail: 'logo excede 2 MB' }, 413)));
    renderEdit();

    await escolherArquivo(png());

    expect(await within(notifications()).findByText('logo excede 2 MB')).toBeInTheDocument();
  });

  it('remover pede confirmação e chama DELETE no endpoint do logo', async () => {
    const fetchMock = editFetch(COM_LOGO, () =>
      okJson({ status: 'atualizado', escritorio: { ...COM_LOGO, logo_url: null } }, 200));
    vi.stubGlobal('fetch', fetchMock);
    renderEdit();

    fireEvent.click(await screen.findByRole('button', { name: 'Remover logo' }));
    const confirmacao = await screen.findByRole('alertdialog', { name: /remover logo/i });
    fireEvent.click(within(confirmacao).getByRole('button', { name: 'Remover' }));

    expect(await within(notifications()).findByText('Logo removido.')).toBeInTheDocument();
    expect((fetchMock.mock.calls as unknown as FetchCall[]).some(
      ([url, init]) => url === '/escritorios/esc-1/logo' && init?.method === 'DELETE',
    )).toBe(true);
  });

  it('cancelar a confirmação não remove o logo', async () => {
    const fetchMock = editFetch(COM_LOGO, () => okJson({}, 200));
    vi.stubGlobal('fetch', fetchMock);
    renderEdit();

    fireEvent.click(await screen.findByRole('button', { name: 'Remover logo' }));
    const confirmacao = await screen.findByRole('alertdialog', { name: /remover logo/i });
    fireEvent.click(within(confirmacao).getByRole('button', { name: 'Cancelar' }));

    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect((fetchMock.mock.calls as unknown as FetchCall[]).some(
      ([, init]) => init?.method === 'DELETE',
    )).toBe(false);
  });

});

describe('AdminEscritorioForm — logo na criação', () => {
  // jsdom não implementa object URLs: o preview usa um URL falso por arquivo.
  beforeEach(() => {
    let n = 0;
    vi.stubGlobal('URL', class extends URL {
      static createObjectURL = vi.fn(() => `blob:preview-${++n}`);
      static revokeObjectURL = vi.fn();
    });
  });
  afterEach(() => {
    // Desmonta antes de restaurar: a desmontagem ainda libera o URL do preview.
    cleanup();
    vi.unstubAllGlobals();
  });

  it('mostra o seletor de PNG/JPEG no lugar do aviso de "depois de salvar"', () => {
    vi.stubGlobal('fetch', createFetch());
    renderCreate();

    expect(screen.getByLabelText('Enviar logo')).toHaveAttribute('accept', 'image/png,image/jpeg');
    expect(screen.getByText(/PNG ou JPEG, até 2 MB/)).toBeInTheDocument();
    expect(screen.queryByText(/depois de salvar/)).not.toBeInTheDocument();
  });

  it('escolher um arquivo mostra o preview, não faz requisição e mantém o que foi digitado', async () => {
    const fetchMock = createFetch();
    vi.stubGlobal('fetch', fetchMock);
    renderCreate();

    await screen.findByRole('option', { name: 'Ana Silva (ana)' });
    fireEvent.change(screen.getByLabelText(/Razão Social/i), { target: { value: 'Silva & Associados Ltda' } });
    const chamadasAntes = fetchMock.mock.calls.length;
    await escolherArquivo(png());

    expect(await screen.findByRole('img', { name: 'Logo do Escritório' })).toHaveAttribute('src', 'blob:preview-1');
    expect(fetchMock.mock.calls.length).toBe(chamadasAntes);
    expect(screen.getByLabelText(/Razão Social/i)).toHaveValue('Silva & Associados Ltda');
  });
  it('"Remover logo" limpa o preview sem pedir confirmação e sem requisição', async () => {
    const fetchMock = createFetch();
    vi.stubGlobal('fetch', fetchMock);
    renderCreate();

    await screen.findByRole('option', { name: 'Ana Silva (ana)' });
    await escolherArquivo(png());
    await screen.findByRole('img', { name: 'Logo do Escritório' });
    const chamadasAntes = fetchMock.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: 'Remover logo' }));

    await waitFor(() => expect(screen.queryByRole('img', { name: 'Logo do Escritório' })).not.toBeInTheDocument());
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.length).toBe(chamadasAntes);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview-1');
  });

  it('trocar o arquivo mostra o novo preview e libera o anterior', async () => {
    vi.stubGlobal('fetch', createFetch());
    renderCreate();

    await escolherArquivo(png());
    await screen.findByRole('img', { name: 'Logo do Escritório' });
    await escolherArquivo(new File([new Uint8Array([255, 216, 255])], 'logo.jpg', { type: 'image/jpeg' }));

    await waitFor(() =>
      expect(screen.getByRole('img', { name: 'Logo do Escritório' })).toHaveAttribute('src', 'blob:preview-2'));
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview-1');
  });
  /** fetch de criação: o POST cria `esc-novo`; o PUT do logo responde `logoResposta`. */
  const createComLogoFetch = (
    postResposta: () => Response = () => okJson({ status: 'criado', escritorio: { ...ESCRITORIO, escritorio_id: 'esc-novo' } }, 201),
    logoResposta: () => Response = () => okJson({ status: 'atualizado', escritorio: COM_LOGO }, 200),
  ) =>
    vi.fn(async (url: string, init?: RequestInit) =>
      url === '/users'
        ? okJson(USERS, 200)
        : url === '/escritorios' && init?.method === 'POST'
        ? postResposta()
        : url === '/escritorios/esc-novo/logo' && init?.method === 'PUT'
        ? logoResposta()
        : okJson({}, 404));

  const preencherTudo = async () => {
    await screen.findByRole('option', { name: 'Ana Silva (ana)' });
    preencherObrigatorios();
    fireEvent.change(screen.getByRole('combobox', { name: 'Responsável' }), {
      target: { value: ESCRITORIO.responsavel_id },
    });
  };

  const escritas = (fetchMock: ReturnType<typeof createComLogoFetch>) =>
    (fetchMock.mock.calls as unknown as FetchCall[]).filter(([, init]) => init?.method && init.method !== 'GET');

  it('Salvar com logo cria o Escritório (JSON) e depois envia o logo (multipart) ao id criado', async () => {
    const fetchMock = createComLogoFetch();
    vi.stubGlobal('fetch', fetchMock);
    renderCreate();

    await preencherTudo();
    const file = png();
    await escolherArquivo(file);
    fireEvent.click(screen.getByRole('button', { name: /^(Salvar|Salvando\.\.\.)$/ }));

    expect(await screen.findByRole('heading', { name: 'Lista de Escritórios' })).toBeInTheDocument();
    expect(within(notifications()).getByText('Escritório cadastrado.')).toBeInTheDocument();
    const [post, put] = escritas(fetchMock);
    expect(post[0]).toBe('/escritorios');
    expect(post[1]?.method).toBe('POST');
    expect(JSON.parse(String(post[1]?.body))).toMatchObject({ razao_social: 'Silva & Associados Ltda' });
    expect(put[0]).toBe('/escritorios/esc-novo/logo');
    expect(put[1]?.method).toBe('PUT');
    expect(put[1]?.body).toBeInstanceOf(FormData);
    expect((put[1]?.body as FormData).get('arquivo')).toBe(file);
  });
  it('Salvar sem logo faz só o POST', async () => {
    const fetchMock = createComLogoFetch();
    vi.stubGlobal('fetch', fetchMock);
    renderCreate();

    await preencherTudo();
    fireEvent.click(screen.getByRole('button', { name: /^(Salvar|Salvando\.\.\.)$/ }));

    expect(await screen.findByRole('heading', { name: 'Lista de Escritórios' })).toBeInTheDocument();
    expect(escritas(fetchMock).map(([url, init]) => `${init?.method} ${url}`)).toEqual(['POST /escritorios']);
  });

  it('formulário inválido com logo escolhido não faz requisição nenhuma', async () => {
    const fetchMock = createComLogoFetch();
    vi.stubGlobal('fetch', fetchMock);
    renderCreate();

    preencherObrigatorios();
    await escolherArquivo(png());
    fireEvent.click(screen.getByRole('button', { name: /^(Salvar|Salvando\.\.\.)$/ }));

    expect(await screen.findByText('Responsável: campo obrigatório.')).toBeInTheDocument();
    expect(escritas(fetchMock)).toEqual([]);
  });

  it('falha no POST avisa, não envia o logo e mantém o formulário com o preview', async () => {
    const fetchMock = createComLogoFetch(() => okJson({ detail: 'conflito' }, 409));
    vi.stubGlobal('fetch', fetchMock);
    renderCreate();

    await preencherTudo();
    await escolherArquivo(png());
    fireEvent.click(screen.getByRole('button', { name: /^(Salvar|Salvando\.\.\.)$/ }));

    expect(await within(notifications()).findByText('conflito')).toBeInTheDocument();
    expect(escritas(fetchMock).map(([url, init]) => `${init?.method} ${url}`)).toEqual(['POST /escritorios']);
    expect(screen.getByRole('img', { name: 'Logo do Escritório' })).toHaveAttribute('src', 'blob:preview-1');
    expect(screen.getByLabelText(/Razão Social/i)).toHaveValue('Silva & Associados Ltda');
    expect(screen.getByRole('button', { name: /^(Salvar|Salvando\.\.\.)$/ })).toBeEnabled();
  });

  it('falha no envio do logo mantém o Escritório, avisa com a mensagem da API e leva à edição dele', async () => {
    const fetchMock = createComLogoFetch(undefined, () => okJson({ detail: 'logo excede 2 MB' }, 413));
    vi.stubGlobal('fetch', fetchMock);
    renderCreate();

    await preencherTudo();
    await escolherArquivo(png());
    fireEvent.click(screen.getByRole('button', { name: /^(Salvar|Salvando\.\.\.)$/ }));

    expect(await screen.findByRole('heading', { name: 'Edição do Escritório' })).toBeInTheDocument();
    const aviso = within(notifications()).getByText(/logo excede 2 MB/);
    expect(aviso).toHaveTextContent(/Escritório cadastrado/);
    expect(within(notifications()).queryByText('Escritório cadastrado.')).not.toBeInTheDocument();
    expect(escritas(fetchMock).some(([, init]) => init?.method === 'DELETE')).toBe(false);
  });

  it('"Salvar" fica desabilitado enquanto o POST e o envio do logo correm', async () => {
    let liberarLogo!: () => void;
    const fetchMock = createComLogoFetch();
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/escritorios/esc-novo/logo') {
        await new Promise<void>((r) => { liberarLogo = r; });
      }
      return fetchMock(url, init);
    }));
    renderCreate();

    await preencherTudo();
    await escolherArquivo(png());
    const salvar = screen.getByRole('button', { name: /^(Salvar|Salvando\.\.\.)$/ });
    fireEvent.click(salvar);

    await waitFor(() => expect(liberarLogo).toBeDefined());
    expect(screen.getByRole('button', { name: /Salvando/i })).toBeDisabled();
    liberarLogo();
    expect(await screen.findByRole('heading', { name: 'Lista de Escritórios' })).toBeInTheDocument();
  });

  it('o seletor e "Remover logo" ficam desabilitados enquanto o cadastro corre', async () => {
    let liberarPost!: () => void;
    const fetchMock = createComLogoFetch();
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/escritorios' && init?.method === 'POST') {
        await new Promise<void>((r) => { liberarPost = r; });
      }
      return fetchMock(url, init);
    }));
    renderCreate();

    await preencherTudo();
    await escolherArquivo(png());
    fireEvent.click(screen.getByRole('button', { name: /^(Salvar|Salvando\.\.\.)$/ }));

    await waitFor(() => expect(liberarPost).toBeDefined());
    expect(screen.getByLabelText('Enviar logo')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Remover logo' })).toBeDisabled();
    liberarPost();
    expect(await screen.findByRole('heading', { name: 'Lista de Escritórios' })).toBeInTheDocument();
  });

  it('falha ao recarregar os dados depois do cadastro não impede o aviso nem a volta à lista', async () => {
    vi.stubGlobal('fetch', createComLogoFetch());
    const client = novoQueryClient();
    renderCreate(client);

    await preencherTudo();
    vi.spyOn(client, 'invalidateQueries').mockRejectedValue(new Error('falha ao recarregar'));
    fireEvent.click(screen.getByRole('button', { name: /^(Salvar|Salvando\.\.\.)$/ }));

    expect(await screen.findByRole('heading', { name: 'Lista de Escritórios' })).toBeInTheDocument();
    expect(within(notifications()).getByText('Escritório cadastrado.')).toBeInTheDocument();
  });
});

describe('AdminEscritorioForm — logo não descarta edições', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('enviar um logo mantém o texto digitado e ainda não salvo', async () => {
    let atual: object = { ...ESCRITORIO, logo_url: null };
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/users') return okJson(USERS, 200);
      if (url === '/escritorios/esc-1/logo' && init?.method === 'PUT') {
        atual = COM_LOGO;
        return okJson({ status: 'atualizado', escritorio: COM_LOGO }, 200);
      }
      return okJson({ status: 'consultado', escritorio: atual }, 200);
    }));
    renderEdit();

    await screen.findByDisplayValue('Silva & Associados Ltda');
    const foro = screen.getByRole('textbox', { name: 'Foro' });
    fireEvent.change(foro, { target: { value: 'Comarca de Mossoró, ainda não salvo.' } });
    await escolherArquivo(png());

    expect(await screen.findByRole('img', { name: 'Logo do Escritório' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Foro' })).toHaveValue('Comarca de Mossoró, ainda não salvo.');
  });
});
