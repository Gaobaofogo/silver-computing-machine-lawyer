import React from 'react';
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation, useNavigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { vi, beforeEach, afterEach } from 'vitest';
import { ClienteList } from './ClienteList';

const okJson = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });

const CLIENTES = [
  { cliente_id: 'c1', nome_completo: 'João da Silva', cpf: '123.456.789-00', estado_civil: 'Solteiro', status: 'Ativo', created_at: '2026-01-10T10:00:00-03:00' },
  { cliente_id: 'c2', nome_completo: 'Maria Oliveira', cpf: '987.654.321-00', estado_civil: 'Casado', status: 'Inativo', created_at: '2026-02-20T10:00:00-03:00' },
];

const LocationProbe: React.FC = () => {
  const location = useLocation();
  return <div data-testid="location">{location.pathname + location.search}</div>;
};

const renderList = (url = '/clientes') => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/clientes" element={<><ClienteList /><LocationProbe /></>} />
          <Route path="/clientes/:id" element={<div>detalhe-cliente-page</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
};

// Abre a lista depois de outra página, com um botão que volta no histórico.
const renderListAfterHome = (url: string) => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const Back: React.FC = () => {
    const navigate = useNavigate();
    return <button type="button" onClick={() => navigate(-1)}>Voltar</button>;
  };
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/inicio', url]} initialIndex={1}>
        <Routes>
          <Route path="/inicio" element={<div>inicio-page</div>} />
          <Route path="/clientes" element={<><ClienteList /><LocationProbe /><Back /></>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
};

const fetchedUrls = (): string[] => (global.fetch as any).mock.calls.map((c: any[]) => decodeURIComponent(String(c[0])));
/** Pedidos da lista com algum filtro (só a paginação não conta). */
const filtradas = () => fetchedUrls().filter((u) => u.startsWith('/clientes?') && !/^\/clientes\?limit=/.test(u));

describe('ClienteList', () => {
  beforeEach(() => {
    global.fetch = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('/clientes')) {
        return Promise.resolve(okJson({ status: 'listado', clientes: CLIENTES, total: 45 }));
      }
      return Promise.resolve(okJson({ status: 'error' }, 404));
    }) as any;
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  test('pede a primeira página em ordem do servidor com limit/offset e mostra o total', async () => {
    renderList();
    expect(await screen.findByText('João da Silva')).toBeInTheDocument();
    expect(fetchedUrls()).toContain('/clientes?limit=20&offset=0');
    expect(screen.getByRole('navigation', { name: 'Paginação' })).toHaveTextContent('45 registros');
    expect(screen.getByRole('navigation', { name: 'Paginação' })).toHaveTextContent('Página 1 de 3');
  });

  test('filtros e página iniciais vêm da URL', async () => {
    renderList('/clientes?nome_completo=João&status=Ativo&page=2');
    expect(await screen.findByText('João da Silva')).toBeInTheDocument();
    expect(screen.getByLabelText(/^Nome Completo$/i)).toHaveValue('João');
    expect(screen.getByLabelText(/^Status$/i)).toHaveValue('Ativo');
    expect(fetchedUrls()).toContain('/clientes?nome_completo=João&status=Ativo&limit=20&offset=20');
    expect(screen.getByRole('navigation', { name: 'Paginação' })).toHaveTextContent('Página 2 de 3');
  });

  test('não tem botão Filtrar; o formulário de filtros continua acessível', async () => {
    renderList();
    await screen.findByText('João da Silva');
    expect(screen.queryByRole('button', { name: /filtrar/i })).not.toBeInTheDocument();
    expect(screen.getByRole('form', { name: 'Filtros' })).toBeInTheDocument();
  });

  test.each([
    ['Status', 'Inativo', 'status=Inativo'],
    ['Estado Civil', 'Casado', 'estado_civil=Casado'],
    ['Área', 'Trabalhista', 'area=Trabalhista'],
  ])('escolher %s aplica na hora, volta para a página 1 e grava na URL', async (rotulo, valor, param) => {
    renderList('/clientes?page=3');
    await screen.findByText('João da Silva');
    fireEvent.change(screen.getByLabelText(new RegExp(`^${rotulo}$`)), { target: { value: valor } });
    expect(fetchedUrls()).toContain(`/clientes?${param}&limit=20&offset=0`);
    expect(screen.getByTestId('location')).toHaveTextContent(`/clientes?${param}`);
    expect(screen.getByTestId('location')).not.toHaveTextContent('page=');
  });

  test.each([
    ['Nome Completo', ['J', 'Jo', 'Joã', 'João'], 'nome_completo=João'],
    ['CPF', ['1', '12', '123'], 'cpf=123'],
  ])('digitar em %s só busca após a pausa de 300 ms, uma vez', async (rotulo, teclas, param) => {
    renderList();
    await screen.findByText('João da Silva');
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const campo = screen.getByLabelText(new RegExp(`^${rotulo}$`));
      for (const valor of teclas) fireEvent.change(campo, { target: { value: valor } });
      expect(campo).toHaveValue(teclas[teclas.length - 1]);
      act(() => vi.advanceTimersByTime(250));
      expect(filtradas()).toEqual([]);
      act(() => vi.advanceTimersByTime(50));
      expect(filtradas()).toEqual([`/clientes?${param}&limit=20&offset=0`]);
      expect(decodeURIComponent(screen.getByTestId('location').textContent!)).toBe(`/clientes?${param}`);
    } finally {
      vi.useRealTimers();
    }
  });

  test.each(['Nome Completo', 'CPF'])('Enter em %s aplica na hora, sem recarregar a página', async (rotulo) => {
    renderList();
    await screen.findByText('João da Silva');
    const campo = screen.getByLabelText(new RegExp(`^${rotulo}$`));
    fireEvent.change(campo, { target: { value: '123' } });
    expect(filtradas()).toEqual([]);
    const naoCancelado = fireEvent.keyDown(campo, { key: 'Enter' });
    expect(naoCancelado).toBe(false);
    expect(filtradas()).toHaveLength(1);
    expect(fireEvent.submit(screen.getByRole('form', { name: 'Filtros' }))).toBe(false);
  });

  test('digitar um nome e logo mudar o Status manda uma só requisição com os dois', async () => {
    renderList();
    await screen.findByText('João da Silva');
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      fireEvent.change(screen.getByLabelText(/^Nome Completo$/), { target: { value: 'João' } });
      fireEvent.change(screen.getByLabelText(/^Status$/), { target: { value: 'Ativo' } });
      act(() => vi.advanceTimersByTime(400));
      expect(filtradas()).toEqual(['/clientes?nome_completo=João&status=Ativo&limit=20&offset=0']);
    } finally {
      vi.useRealTimers();
    }
  });

  test('limpar um campo traz de volta a requisição sem filtro', async () => {
    renderList('/clientes?status=Ativo');
    await screen.findByText('João da Silva');
    (global.fetch as any).mockClear();
    fireEvent.change(screen.getByLabelText(/^Status$/), { target: { value: '' } });
    await waitFor(() => expect(fetchedUrls()).toContain('/clientes?limit=20&offset=0'));
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/clientes$/);
  });

  test('Limpar filtros fica visível e habilitado mesmo sem filtro', async () => {
    renderList();
    await screen.findByText('João da Silva');
    expect(screen.getByRole('button', { name: 'Limpar filtros' })).toBeEnabled();
  });

  test('Limpar filtros esvazia todos os campos, pede a lista sem filtro a partir da página 1 e limpa a URL', async () => {
    renderList('/clientes?nome_completo=João&cpf=123&estado_civil=Casado&status=Ativo&area=Trabalhista&page=2');
    await screen.findByText('João da Silva');
    (global.fetch as any).mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }));
    expect(screen.getByLabelText(/^Nome Completo$/)).toHaveValue('');
    expect(screen.getByLabelText(/^CPF$/)).toHaveValue('');
    expect(screen.getByLabelText(/^Estado Civil$/)).toHaveDisplayValue('Todos');
    expect(screen.getByLabelText(/^Status$/)).toHaveDisplayValue('Todos');
    expect(screen.getByLabelText(/^Área$/)).toHaveDisplayValue('Todas');
    await waitFor(() => expect(fetchedUrls()).toEqual(['/clientes?limit=20&offset=0']));
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/clientes$/);
  });

  test('Limpar filtros troca a entrada do histórico: Voltar sai da lista', async () => {
    renderListAfterHome('/clientes?status=Ativo');
    await screen.findByText('João da Silva');
    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(/^\/clientes$/));
    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(await screen.findByText('inicio-page')).toBeInTheDocument();
  });

  test('Limpar filtros com nome pendente esvazia o campo e o nome antigo não volta após a pausa', async () => {
    renderList('/clientes?status=Ativo');
    await screen.findByText('João da Silva');
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      fireEvent.change(screen.getByLabelText(/^Nome Completo$/), { target: { value: 'antigo' } });
      fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }));
      expect(screen.getByLabelText(/^Nome Completo$/)).toHaveValue('');
      act(() => vi.advanceTimersByTime(300));
      await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(/^\/clientes$/));
      expect(screen.getByLabelText(/^Nome Completo$/)).toHaveValue('');
      expect(fetchedUrls().some((u) => u.includes('antigo'))).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  test('Enter em Nome Completo aplica o texto e não limpa os filtros', async () => {
    renderList('/clientes?status=Ativo');
    await screen.findByText('João da Silva');
    const campo = screen.getByLabelText(/^Nome Completo$/);
    fireEvent.change(campo, { target: { value: 'João' } });
    fireEvent.keyDown(campo, { key: 'Enter' });
    fireEvent.submit(screen.getByRole('form', { name: 'Filtros' }));
    await waitFor(() => expect(decodeURIComponent(screen.getByTestId('location').textContent!)).toContain('nome_completo=João'));
    expect(screen.getByTestId('location')).toHaveTextContent('status=Ativo');
    expect(campo).toHaveValue('João');
    expect(screen.getByLabelText(/^Status$/)).toHaveValue('Ativo');
  });

  test('próxima página grava page na URL e pede o offset seguinte', async () => {
    renderList();
    await screen.findByText('João da Silva');
    fireEvent.click(screen.getByRole('button', { name: 'Próxima página' }));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/clientes?page=2'));
    await waitFor(() => expect(fetchedUrls()).toContain('/clientes?limit=20&offset=20'));
  });

  test('status aparece como badge com o tom do domínio', async () => {
    renderList();
    await screen.findByText('João da Silva');
    const badges = screen.getAllByTestId('status-badge');
    expect(badges.map((b) => [b.textContent, b.getAttribute('data-tone')])).toEqual([
      ['Ativo', 'success'],
      ['Inativo', 'neutral'],
    ]);
  });

  test('erro da API aparece no lugar da tabela', async () => {
    global.fetch = vi.fn(() => Promise.resolve(okJson({ detail: 'falha no servidor' }, 500))) as any;
    renderList();
    expect(await screen.findByRole('alert')).toHaveTextContent('falha no servidor');
  });

  test('não mostra botões de exportação da lista', async () => {
    renderList();
    await screen.findByText('João da Silva');
    expect(screen.queryByRole('button', { name: 'Exportar CSV' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Exportar PDF' })).not.toBeInTheDocument();
  });

  test('renderiza linhas da resposta', async () => {
    renderList();
    await waitFor(() => screen.findByText('João da Silva'));
    expect(await screen.findByText('Maria Oliveira')).toBeInTheDocument();
    expect(screen.getByText('123.456.789-00')).toBeInTheDocument();
    expect(screen.getAllByText('Solteiro').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Casado').length).toBeGreaterThanOrEqual(1);
  });

  test('mudar todos os campos envia todos os parâmetros', async () => {
    renderList();
    await screen.findByText('João da Silva');
    fireEvent.change(screen.getByLabelText(/^Nome Completo$/i), { target: { value: 'João' } });
    fireEvent.change(screen.getByLabelText(/^CPF$/i), { target: { value: '123' } });
    fireEvent.change(screen.getByLabelText(/^Estado Civil$/i), { target: { value: 'Solteiro' } });
    fireEvent.change(screen.getByLabelText(/^Status$/i), { target: { value: 'Ativo' } });
    fireEvent.change(screen.getByLabelText(/^Área$/i), { target: { value: 'Trabalhista' } });
    await waitFor(() =>
      expect(fetchedUrls()).toContain(
        '/clientes?nome_completo=João&cpf=123&estado_civil=Solteiro&status=Ativo&area=Trabalhista&limit=20&offset=0',
      ),
    );
  });

  test('clique na linha navega para /clientes/:id', async () => {
    renderList();
    await waitFor(() => screen.findByText('João da Silva'));
    const cell = await screen.findByText('João da Silva');
    fireEvent.click(cell.closest('tr')!);
    expect(await screen.findByText('detalhe-cliente-page')).toBeInTheDocument();
  });

  test('quando nao ha clientes exibe mensagem', async () => {
    global.fetch = vi.fn(() => Promise.resolve(okJson({ status: 'listado', clientes: [], total: 0 }))) as any;
    renderList();
    expect(await screen.findByText('Nenhum cliente encontrado.')).toBeInTheDocument();
  });
});
describe('ClienteList — Declaração de Hipossuficiência', () => {
  const ROWS = [
    { cliente_id: 'c1', nome_completo: 'João da Silva', cpf: '123.456.789-00', estado_civil: 'Solteiro', status: 'Ativo' },
    { cliente_id: 'c2', nome_completo: 'Maria Oliveira', cpf: '987.654.321-00', estado_civil: 'Casado', status: 'Ativo' },
  ];
  const pdf = (filename: string) =>
    new Response(new Blob(['%PDF-1.4'], { type: 'application/pdf' }), {
      status: 200,
      headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename=${filename}` },
    });

  let downloads: string[];
  let reportResponse: () => Promise<Response>;

  beforeEach(() => {
    downloads = [];
    reportResponse = () => Promise.resolve(pdf('declaracao_hipossufencia_c1.pdf'));
    (URL as any).createObjectURL = vi.fn(() => 'blob:fake');
    (URL as any).revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download);
    });
    global.fetch = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('/clientes')) return Promise.resolve(okJson({ status: 'listado', clientes: ROWS }));
      if (url.startsWith('/reports/')) return reportResponse();
      return Promise.resolve(okJson({ status: 'error' }, 404));
    }) as any;
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const botaoDeclaracao = (nome: string) =>
    screen.findByRole('button', { name: `Gerar Declaração de Hipossuficiência para ${nome}` });

  test('chama o endpoint do cliente e baixa com o nome de arquivo enviado pelo servidor', async () => {
    renderList();
    fireEvent.click(await botaoDeclaracao('João da Silva'));
    await waitFor(() => expect(downloads).toEqual(['declaracao_hipossufencia_c1.pdf']));
    const call = (global.fetch as any).mock.calls.find((c: any[]) => String(c[0]).startsWith('/reports/'));
    expect(call[0]).toBe('/reports/hipossufencia/c1');
    expect(call[1]).toMatchObject({ credentials: 'include' });
    expect(screen.queryByText('detalhe-cliente-page')).not.toBeInTheDocument();
  });

  test('durante a geração só o botão clicado mostra "Gerando..."', async () => {
    let release!: () => void;
    reportResponse = () => new Promise((r) => { release = () => r(pdf('declaracao_hipossufencia_c1.pdf')); });
    renderList();
    const botao = await botaoDeclaracao('João da Silva');
    fireEvent.click(botao);
    await waitFor(() => expect(botao).toHaveTextContent('Gerando...'));
    expect(screen.getAllByText('Gerando...')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Gerar Procuração por Cliente para João da Silva' }))
      .toHaveTextContent('Procuração por Cliente');
    release();
    await waitFor(() => expect(botao).toHaveTextContent('Declaração de Hipossuficiência'));
  });

  test('exibe a mensagem de erro do backend', async () => {
    reportResponse = () => Promise.resolve(okJson({ detail: 'Não foi possível decifrar os dados sensíveis do cliente' }, 500));
    renderList();
    fireEvent.click(await botaoDeclaracao('João da Silva'));
    expect(await screen.findByText(/Não foi possível decifrar os dados sensíveis do cliente/)).toBeInTheDocument();
    expect(downloads).toEqual([]);
  });

  test('401 durante o download redireciona para /login', async () => {
    const assign = vi.fn();
    vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, assign } as any);
    reportResponse = () => Promise.resolve(okJson({ detail: 'não autenticado' }, 401));
    renderList();
    fireEvent.click(await botaoDeclaracao('João da Silva'));
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/login'));
  });
});

describe('ClienteList — Contrato por Cliente', () => {
  const ROWS = [
    { cliente_id: 'c1', nome_completo: 'João da Silva', cpf: '123.456.789-00', estado_civil: 'Solteiro', status: 'Ativo' },
    { cliente_id: 'c2', nome_completo: 'Maria Oliveira', cpf: '987.654.321-00', estado_civil: 'Casado', status: 'Ativo' },
  ];
  const PROCESSOS = [
    { processo_id: 'p1', numero_processo: '0000123-45.2026.5.21.0011', data_autua: '2026-03-15', area: 'Direito do Trabalho', rito: 'Ordinário', reclamado_nome: 'ZORTEA CONSTRUÇÕES LTDA' },
    { processo_id: 'p2', numero_processo: null, data_autua: null, area: 'Direito do Trabalho', rito: 'Sumaríssimo', reclamado_nome: 'ZORTEA CONSTRUÇÕES LTDA' },
  ];
  const pdf = (filename?: string) =>
    new Response(new Blob(['%PDF-1.4'], { type: 'application/pdf' }), {
      status: 200,
      headers: filename
        ? { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename=${filename}` }
        : { 'Content-Type': 'application/pdf' },
    });

  let downloads: string[];
  let listingResponse: () => Promise<Response>;
  let contratoResponse: () => Promise<Response>;

  const fetchedUrls = (): string[] => (global.fetch as any).mock.calls.map((c: any[]) => String(c[0]));

  beforeEach(() => {
    downloads = [];
    listingResponse = () => Promise.resolve(okJson({ processos: PROCESSOS }));
    contratoResponse = () => Promise.resolve(pdf('contrato_por_cliente_c1_p1.pdf'));
    (URL as any).createObjectURL = vi.fn(() => 'blob:fake');
    (URL as any).revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download);
    });
    global.fetch = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('/clientes')) return Promise.resolve(okJson({ status: 'listado', clientes: ROWS }));
      if (/^\/reports\/contrato\/[^/?]+\/processos$/.test(url)) return listingResponse();
      if (url.startsWith('/reports/contrato/')) return contratoResponse();
      return Promise.resolve(okJson({ status: 'error' }, 404));
    }) as any;
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const abrirDialogo = async (nome = 'João da Silva') => {
    fireEvent.click(await screen.findByRole('button', { name: `Gerar Contrato por Cliente para ${nome}` }));
    return screen.findByRole('dialog', { name: `Contrato por Cliente — ${nome}` });
  };

  test('o botão abre o diálogo e consulta os processos daquele cliente', async () => {
    renderList();
    await abrirDialogo('Maria Oliveira');
    await waitFor(() => expect(fetchedUrls()).toContain('/reports/contrato/c2/processos'));
    expect(fetchedUrls()).not.toContain('/reports/contrato/c1/processos');
    expect(screen.queryByText('detalhe-cliente-page')).not.toBeInTheDocument();
  });

  test('o diálogo tem uma única linha de ações: Cancelar e Gerar', async () => {
    renderList();
    const dialog = await abrirDialogo();
    const cancelar = within(dialog).getAllByRole('button', { name: 'Cancelar' });
    expect(cancelar).toHaveLength(1);
    expect(cancelar[0].parentElement).toBe(within(dialog).getByRole('button', { name: 'Gerar' }).parentElement);
    fireEvent.click(cancelar[0]);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('lista os processos como opções com reclamado, área, rito, número e autuação', async () => {
    renderList();
    const dialog = await abrirDialogo();
    const opcoes = await within(dialog).findAllByRole('radio');
    expect(opcoes).toHaveLength(2);
    expect(within(dialog).getByRole('radiogroup', { name: 'Escolha o processo' })).toContainElement(opcoes[0]);
    expect(opcoes[0]).toHaveAccessibleName(
      'ZORTEA CONSTRUÇÕES LTDA · Direito do Trabalho · Ordinário nº 0000123-45.2026.5.21.0011 autuado em 15/03/2026',
    );
    expect(opcoes[1]).toHaveAccessibleName('ZORTEA CONSTRUÇÕES LTDA · Direito do Trabalho · Sumaríssimo');
    expect(opcoes.every((o) => !(o as HTMLInputElement).checked)).toBe(true);
  });

  test('sem processos mostra a mensagem de vazio', async () => {
    listingResponse = () => Promise.resolve(okJson({ processos: [] }));
    renderList();
    const dialog = await abrirDialogo();
    expect(await within(dialog).findByText('Este cliente não possui processos cadastrados.')).toBeInTheDocument();
    expect(within(dialog).queryByRole('radio')).not.toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Gerar' })).toBeDisabled();
  });

  test('mostra carregamento enquanto a lista não chega', async () => {
    let release!: () => void;
    listingResponse = () => new Promise((r) => { release = () => r(okJson({ processos: PROCESSOS })); });
    renderList();
    const dialog = await abrirDialogo();
    expect(await within(dialog).findByText('Carregando processos...')).toBeInTheDocument();
    release();
    expect(await within(dialog).findAllByRole('radio')).toHaveLength(2);
    expect(within(dialog).queryByText('Carregando processos...')).not.toBeInTheDocument();
  });

  test('erro na listagem mostra o detail do backend no diálogo', async () => {
    listingResponse = () => Promise.resolve(okJson({ detail: 'apenas advogados vinculados ao escritório podem gerar o contrato' }, 403));
    renderList();
    const dialog = await abrirDialogo();
    expect(await within(dialog).findByText(/apenas advogados vinculados ao escritório podem gerar o contrato/)).toBeInTheDocument();
  });

  test('"Gerar" só habilita após escolher; gera com id_processo e baixa com o nome do servidor', async () => {
    renderList();
    const dialog = await abrirDialogo();
    const gerar = within(dialog).getByRole('button', { name: 'Gerar' });
    expect(gerar).toBeDisabled();
    fireEvent.click((await within(dialog).findAllByRole('radio'))[1]);
    expect(gerar).toBeEnabled();
    fireEvent.click(gerar);
    await waitFor(() => expect(downloads).toEqual(['contrato_por_cliente_c1_p1.pdf']));
    const call = (global.fetch as any).mock.calls.find((c: any[]) => String(c[0]).startsWith('/reports/contrato/c1?'));
    expect(call[0]).toBe('/reports/contrato/c1?id_processo=p2');
    expect(call[1]).toMatchObject({ credentials: 'include' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.queryByText('detalhe-cliente-page')).not.toBeInTheDocument();
  });

  test('sem Content-Disposition baixa com o nome padrão', async () => {
    contratoResponse = () => Promise.resolve(pdf());
    renderList();
    const dialog = await abrirDialogo();
    fireEvent.click((await within(dialog).findAllByRole('radio'))[1]);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Gerar' }));
    await waitFor(() => expect(downloads).toEqual(['contrato_por_cliente_c1_p2.pdf']));
  });

  const escolherEGerar = async (dialog: HTMLElement) => {
    fireEvent.click((await within(dialog).findAllByRole('radio'))[0]);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Gerar' }));
  };

  test('durante a geração mostra "Gerando..." e bloqueia novo clique', async () => {
    let release!: () => void;
    contratoResponse = () => new Promise((r) => { release = () => r(pdf('contrato_por_cliente_c1_p1.pdf')); });
    renderList();
    const dialog = await abrirDialogo();
    await escolherEGerar(dialog);
    const gerando = await within(dialog).findByRole('button', { name: 'Gerando...' });
    expect(gerando).toBeDisabled();
    expect(gerando).toHaveAttribute('aria-busy', 'true');
    fireEvent.click(gerando);
    expect(fetchedUrls().filter((u) => u.startsWith('/reports/contrato/c1?'))).toHaveLength(1);
    release();
    await waitFor(() => expect(downloads).toEqual(['contrato_por_cliente_c1_p1.pdf']));
  });

  test('durante a geração o botão da linha mostra "Gerando..." e fica desabilitado', async () => {
    let release!: () => void;
    contratoResponse = () => new Promise((r) => { release = () => r(pdf('contrato_por_cliente_c1_p1.pdf')); });
    renderList();
    const dialog = await abrirDialogo();
    await escolherEGerar(dialog);
    // Com o diálogo aberto, o fundo fica aria-hidden (modal); a linha continua visível atrás dele.
    const linha = screen.getByRole('button', { name: 'Gerar Contrato por Cliente para João da Silva', hidden: true });
    await waitFor(() => expect(linha).toHaveTextContent('Gerando...'));
    expect(linha).toBeDisabled();
    expect(linha).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('button', { name: 'Gerar Contrato por Cliente para Maria Oliveira', hidden: true })).toHaveTextContent('Contrato por Cliente');
    release();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(linha).toHaveTextContent('Contrato por Cliente');
    expect(linha).toBeEnabled();
  });

  test('durante a geração Cancelar, X e o fundo não fecham o diálogo', async () => {
    let release!: () => void;
    contratoResponse = () => new Promise((r) => { release = () => r(pdf('contrato_por_cliente_c1_p1.pdf')); });
    renderList();
    const dialog = await abrirDialogo();
    await escolherEGerar(dialog);
    await within(dialog).findByRole('button', { name: 'Gerando...' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Fechar' }));
    fireEvent.click(dialog.querySelector('[aria-hidden="true"]')!);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    release();
    await waitFor(() => expect(downloads).toEqual(['contrato_por_cliente_c1_p1.pdf']));
  });

  test('erro na geração mostra o detail do backend no diálogo e não baixa', async () => {
    contratoResponse = () => Promise.resolve(okJson({ detail: 'OAB do advogado não cadastrada' }, 409));
    renderList();
    const dialog = await abrirDialogo();
    await escolherEGerar(dialog);
    expect(await within(dialog).findByText(/OAB do advogado não cadastrada/)).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Gerar' })).toBeEnabled();
    expect(downloads).toEqual([]);
  });

  test('401 na geração redireciona para /login', async () => {
    const assign = vi.fn();
    vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, assign } as any);
    contratoResponse = () => Promise.resolve(okJson({ detail: 'não autenticado' }, 401));
    renderList();
    const dialog = await abrirDialogo();
    await escolherEGerar(dialog);
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/login'));
  });

  test('"Cancelar" fecha o diálogo sem gerar', async () => {
    renderList();
    const dialog = await abrirDialogo();
    fireEvent.click((await within(dialog).findAllByRole('radio'))[0]);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(fetchedUrls().some((u) => u.startsWith('/reports/contrato/c1?'))).toBe(false);
    expect(downloads).toEqual([]);
    expect(screen.queryByText('detalhe-cliente-page')).not.toBeInTheDocument();
  });
});

describe('ClienteList — Processos por Cliente', () => {
  const ROWS = [
    { cliente_id: 'c1', nome_completo: 'João da Silva', cpf: '123.456.789-00', estado_civil: 'Solteiro', status: 'Ativo' },
    { cliente_id: 'c2', nome_completo: 'Maria Oliveira', cpf: '987.654.321-00', estado_civil: 'Casado', status: 'Ativo' },
  ];
  const RECLAMADOS = [
    { reclamado_id: 'r1', nome: 'ACME INDÚSTRIA S.A.', quantidade_processos: 1 },
    { reclamado_id: 'r2', nome: 'ZORTEA CONSTRUÇÕES LTDA', quantidade_processos: 3 },
  ];
  const pdf = (filename?: string) =>
    new Response(new Blob(['%PDF-1.4'], { type: 'application/pdf' }), {
      status: 200,
      headers: filename
        ? { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename=${filename}` }
        : { 'Content-Type': 'application/pdf' },
    });

  let downloads: string[];
  let optionsResponse: () => Promise<Response>;
  let reportResponse: () => Promise<Response>;

  const fetchedUrls = (): string[] => (global.fetch as any).mock.calls.map((c: any[]) => String(c[0]));
  const reportCalls = (id = 'c1') => fetchedUrls().filter((u) => u.startsWith(`/reports/processos-por-cliente/${id}?`));

  beforeEach(() => {
    downloads = [];
    optionsResponse = () => Promise.resolve(okJson({ reclamados: RECLAMADOS }));
    reportResponse = () => Promise.resolve(pdf('processos_por_cliente_c1_r2.pdf'));
    (URL as any).createObjectURL = vi.fn(() => 'blob:fake');
    (URL as any).revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download);
    });
    global.fetch = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('/clientes')) return Promise.resolve(okJson({ status: 'listado', clientes: ROWS }));
      if (/^\/reports\/processos-por-cliente\/[^/?]+\/reclamados$/.test(url)) return optionsResponse();
      if (url.startsWith('/reports/processos-por-cliente/')) return reportResponse();
      return Promise.resolve(okJson({ status: 'error' }, 404));
    }) as any;
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const abrirDialogo = async (nome = 'João da Silva') => {
    fireEvent.click(await screen.findByRole('button', { name: `Gerar Processos por Cliente para ${nome}` }));
    return screen.findByRole('dialog', { name: `Processos por Cliente — ${nome}` });
  };

  test('cada linha tem o botão; ele abre o diálogo e consulta os reclamados daquele cliente sem navegar', async () => {
    renderList();
    expect(await screen.findByRole('button', { name: 'Gerar Processos por Cliente para João da Silva' })).toHaveTextContent('Processos por Cliente');
    expect(screen.getByRole('button', { name: 'Gerar Processos por Cliente para Maria Oliveira' })).toBeInTheDocument();
    await abrirDialogo('Maria Oliveira');
    await waitFor(() => expect(fetchedUrls()).toContain('/reports/processos-por-cliente/c2/reclamados'));
    expect(fetchedUrls()).not.toContain('/reports/processos-por-cliente/c1/reclamados');
    expect(screen.queryByText('detalhe-cliente-page')).not.toBeInTheDocument();
  });

  test('lista os reclamados como opções com nome e quantidade de processos', async () => {
    renderList();
    const dialog = await abrirDialogo();
    const opcoes = await within(dialog).findAllByRole('radio');
    expect(opcoes).toHaveLength(2);
    expect(within(dialog).getByRole('radiogroup', { name: 'Escolha o reclamado' })).toContainElement(opcoes[0]);
    expect(opcoes[0]).toHaveAccessibleName('ACME INDÚSTRIA S.A. · 1 processo');
    expect(opcoes[1]).toHaveAccessibleName('ZORTEA CONSTRUÇÕES LTDA · 3 processos');
    expect(opcoes.every((o) => !(o as HTMLInputElement).checked)).toBe(true);
  });

  test('mostra carregamento enquanto os reclamados não chegam', async () => {
    let release!: () => void;
    optionsResponse = () => new Promise((r) => { release = () => r(okJson({ reclamados: RECLAMADOS })); });
    renderList();
    const dialog = await abrirDialogo();
    expect(await within(dialog).findByText('Carregando reclamados...')).toBeInTheDocument();
    release();
    expect(await within(dialog).findAllByRole('radio')).toHaveLength(2);
    expect(within(dialog).queryByText('Carregando reclamados...')).not.toBeInTheDocument();
  });

  test('sem processos mostra a mensagem de vazio e Gerar fica desabilitado', async () => {
    optionsResponse = () => Promise.resolve(okJson({ reclamados: [] }));
    renderList();
    const dialog = await abrirDialogo();
    expect(await within(dialog).findByText('Este cliente não possui processos cadastrados.')).toBeInTheDocument();
    expect(within(dialog).queryByRole('radio')).not.toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Gerar' })).toBeDisabled();
  });

  test('erro ao carregar os reclamados mostra o detail do backend no diálogo', async () => {
    optionsResponse = () => Promise.resolve(okJson({ detail: 'Cliente não encontrado ou não pertence ao seu escritório' }, 404));
    renderList();
    const dialog = await abrirDialogo();
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Erro: Cliente não encontrado ou não pertence ao seu escritório');
  });

  test('"Gerar" só habilita após escolher; gera com id_reclamado, baixa com o nome do servidor e fecha', async () => {
    renderList();
    const dialog = await abrirDialogo();
    const gerar = within(dialog).getByRole('button', { name: 'Gerar' });
    expect(gerar).toBeDisabled();
    fireEvent.click((await within(dialog).findAllByRole('radio'))[1]);
    expect(gerar).toBeEnabled();
    fireEvent.click(gerar);
    await waitFor(() => expect(downloads).toEqual(['processos_por_cliente_c1_r2.pdf']));
    const call = (global.fetch as any).mock.calls.find((c: any[]) => String(c[0]).startsWith('/reports/processos-por-cliente/c1?'));
    expect(call[0]).toBe('/reports/processos-por-cliente/c1?id_reclamado=r2');
    expect(call[1]).toMatchObject({ credentials: 'include' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.queryByText('detalhe-cliente-page')).not.toBeInTheDocument();
  });

  test('sem Content-Disposition baixa com o nome padrão', async () => {
    reportResponse = () => Promise.resolve(pdf());
    renderList();
    const dialog = await abrirDialogo();
    fireEvent.click((await within(dialog).findAllByRole('radio'))[0]);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Gerar' }));
    await waitFor(() => expect(downloads).toEqual(['processos_por_cliente_c1_r1.pdf']));
  });

  const escolherEGerar = async (dialog: HTMLElement) => {
    fireEvent.click((await within(dialog).findAllByRole('radio'))[1]);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Gerar' }));
  };

  test('durante a geração mostra "Gerando..." e bloqueia novo clique', async () => {
    let release!: () => void;
    reportResponse = () => new Promise((r) => { release = () => r(pdf('processos_por_cliente_c1_r2.pdf')); });
    renderList();
    const dialog = await abrirDialogo();
    await escolherEGerar(dialog);
    const gerando = await within(dialog).findByRole('button', { name: 'Gerando...' });
    expect(gerando).toBeDisabled();
    expect(gerando).toHaveAttribute('aria-busy', 'true');
    fireEvent.click(gerando);
    expect(reportCalls()).toHaveLength(1);
    release();
    await waitFor(() => expect(downloads).toEqual(['processos_por_cliente_c1_r2.pdf']));
  });

  test('durante a geração os botões de relatório da lista ficam desabilitados', async () => {
    let release!: () => void;
    reportResponse = () => new Promise((r) => { release = () => r(pdf('processos_por_cliente_c1_r2.pdf')); });
    renderList();
    const dialog = await abrirDialogo();
    await escolherEGerar(dialog);
    // Com o diálogo aberto, o fundo fica aria-hidden (modal); a linha continua visível atrás dele.
    const linha = screen.getByRole('button', { name: 'Gerar Processos por Cliente para João da Silva', hidden: true });
    await waitFor(() => expect(linha).toHaveTextContent('Gerando...'));
    expect(linha).toBeDisabled();
    expect(linha).toHaveAttribute('aria-busy', 'true');
    const outros = [
      'Gerar Processos por Cliente para Maria Oliveira',
      'Gerar Contrato por Cliente para João da Silva',
      'Gerar Declaração de Hipossuficiência para Maria Oliveira',
      'Gerar Procuração por Cliente para Maria Oliveira',
    ].map((name) => screen.getByRole('button', { name, hidden: true }));
    outros.forEach((b) => expect(b).toBeDisabled());
    expect(outros[0]).toHaveTextContent('Processos por Cliente');
    release();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(linha).toHaveTextContent('Processos por Cliente');
    expect(linha).toBeEnabled();
    outros.forEach((b) => expect(b).toBeEnabled());
  });

  test('durante a geração Cancelar, X e o fundo não fecham o diálogo', async () => {
    let release!: () => void;
    reportResponse = () => new Promise((r) => { release = () => r(pdf('processos_por_cliente_c1_r2.pdf')); });
    renderList();
    const dialog = await abrirDialogo();
    await escolherEGerar(dialog);
    await within(dialog).findByRole('button', { name: 'Gerando...' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Fechar' }));
    fireEvent.click(dialog.querySelector('[aria-hidden="true"]')!);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    release();
    await waitFor(() => expect(downloads).toEqual(['processos_por_cliente_c1_r2.pdf']));
  });

  test('erro na geração mostra o detail do backend no diálogo, mantém aberto e libera a lista', async () => {
    reportResponse = () => Promise.resolve(okJson({ detail: 'Nenhum processo deste cliente contra este reclamado' }, 404));
    renderList();
    const dialog = await abrirDialogo();
    await escolherEGerar(dialog);
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Erro: Nenhum processo deste cliente contra este reclamado');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Gerar' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Gerar Contrato por Cliente para João da Silva', hidden: true })).toBeEnabled();
    expect(downloads).toEqual([]);
  });

  test('401 na geração redireciona para /login', async () => {
    const assign = vi.fn();
    vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, assign } as any);
    reportResponse = () => Promise.resolve(okJson({ detail: 'não autenticado' }, 401));
    renderList();
    const dialog = await abrirDialogo();
    await escolherEGerar(dialog);
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/login'));
  });

  test('"Cancelar" fecha o diálogo sem gerar', async () => {
    renderList();
    const dialog = await abrirDialogo();
    fireEvent.click((await within(dialog).findAllByRole('radio'))[0]);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(reportCalls()).toHaveLength(0);
    expect(downloads).toEqual([]);
    expect(screen.queryByText('detalhe-cliente-page')).not.toBeInTheDocument();
  });
});
