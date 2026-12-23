import React from 'react';
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation, useNavigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { vi, beforeEach, afterEach } from 'vitest';
import { ReclamadoList } from './ReclamadoList';
import { ToastProvider } from '../../ui/Toast';
import { openActionMenu } from '../../ui/actionMenuTestUtils';

const okJson = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });

const RECLAMADOS = [
  { reclamado_id: 'r1', tipo: 'pf', nome: 'João da Silva', cpf: '411.133.456-32', cnpj: null, razao: null },
  // PJ com nome preenchido: a linha deve exibir a razão social, não o nome.
  { reclamado_id: 'r2', tipo: 'pj', nome: 'Contato Interno', razao: 'Empresa XYZ Ltda', cpf: null, cnpj: '11.222.333/0001-81' },
];

const LocationProbe: React.FC = () => {
  const location = useLocation();
  return <div data-testid="location">{location.pathname + location.search}</div>;
};

const renderList = (url = '/reclamados') => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <MemoryRouter initialEntries={[url]}>
          <Routes>
            <Route path="/reclamados" element={<><ReclamadoList /><LocationProbe /></>} />
            <Route path="/reclamados/:id" element={<DetailProbe />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>
  );
};

const DetailProbe: React.FC = () => {
  const location = useLocation();
  return <div>detalhe-reclamado-page {location.pathname}</div>;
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
      <ToastProvider>
        <MemoryRouter initialEntries={['/inicio', url]} initialIndex={1}>
          <Routes>
            <Route path="/inicio" element={<div>inicio-page</div>} />
            <Route path="/reclamados" element={<><ReclamadoList /><LocationProbe /><Back /></>} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>
  );
};

const fetchedUrls = (): string[] => (global.fetch as any).mock.calls.map((c: any[]) => decodeURIComponent(String(c[0])));

describe('ReclamadoList', () => {
  beforeEach(() => {
    global.fetch = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('/reclamados')) {
        return Promise.resolve(okJson({ status: 'listado', reclamados: RECLAMADOS, total: 45 }));
      }
      return Promise.resolve(okJson({ status: 'error' }, 404));
    }) as any;
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  test('pede a primeira página com limit/offset e mostra o total', async () => {
    renderList();
    expect(await screen.findByText('João da Silva')).toBeInTheDocument();
    expect(fetchedUrls()).toContain('/reclamados?limit=20&offset=0');
    expect(screen.getByRole('navigation', { name: 'Paginação' })).toHaveTextContent('45 registros');
    expect(screen.getByRole('navigation', { name: 'Paginação' })).toHaveTextContent('Página 1 de 3');
  });

  test('PF exibe nome e CPF; PJ exibe razão social e CNPJ', async () => {
    renderList();
    await screen.findByText('João da Silva');
    expect(screen.getByText('Empresa XYZ Ltda')).toBeInTheDocument();
    expect(screen.queryByText('Contato Interno')).not.toBeInTheDocument();
    expect(screen.getByText('411.133.456-32')).toBeInTheDocument();
    expect(screen.getByText('11.222.333/0001-81')).toBeInTheDocument();
  });

  test('tipo aparece como badge com o tom do domínio', async () => {
    renderList();
    await screen.findByText('João da Silva');
    const badges = screen.getAllByTestId('tipo-badge');
    expect(badges.map((b) => [b.textContent, b.getAttribute('data-tone')])).toEqual([
      ['Pessoa Física', 'info'],
      ['Pessoa Jurídica', 'neutral'],
    ]);
  });

  test('filtros e página iniciais vêm da URL', async () => {
    renderList('/reclamados?tipo=pj&razao=XYZ&page=2');
    expect(await screen.findByText('Empresa XYZ Ltda')).toBeInTheDocument();
    expect(screen.getByLabelText(/^Tipo$/i)).toHaveValue('pj');
    expect(screen.getByLabelText(/^Razão Social$/i)).toHaveValue('XYZ');
    expect(fetchedUrls()).toContain('/reclamados?tipo=pj&razao=XYZ&limit=20&offset=20');
    expect(screen.getByRole('navigation', { name: 'Paginação' })).toHaveTextContent('Página 2 de 3');
  });

  test('não tem botão Filtrar; o formulário de filtros continua acessível', async () => {
    renderList();
    await screen.findByText('João da Silva');
    expect(screen.queryByRole('button', { name: /filtrar/i })).not.toBeInTheDocument();
    expect(screen.getByRole('form', { name: 'Filtros' })).toBeInTheDocument();
  });

  test('aplicar filtros volta para a página 1, grava na URL e envia à API', async () => {
    renderList('/reclamados?page=3');
    await screen.findByText('João da Silva');
    fireEvent.change(screen.getByLabelText(/^Nome$/i), { target: { value: 'Silva' } });
    fireEvent.change(screen.getByLabelText(/^CPF$/i), { target: { value: '411' } });
    fireEvent.change(screen.getByLabelText(/^CNPJ$/i), { target: { value: '11.222' } });
    fireEvent.change(screen.getByLabelText(/^Tipo$/i), { target: { value: 'pf' } });
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent('/reclamados?nome=Silva&cpf=411&cnpj=11.222&tipo=pf'),
    );
    expect(screen.getByTestId('location')).not.toHaveTextContent('page=');
    await waitFor(() =>
      expect(fetchedUrls()).toContain('/reclamados?tipo=pf&nome=Silva&cpf=411&cnpj=11.222&limit=20&offset=0'),
    );
  });

  test('selecionar um Tipo envia o filtro na hora, grava na URL e volta à página 1', async () => {
    renderList('/reclamados?page=2');
    await screen.findByText('João da Silva');
    fireEvent.change(screen.getByLabelText(/^Tipo$/i), { target: { value: 'pj' } });
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/reclamados\?tipo=pj$/);
    await waitFor(() => expect(fetchedUrls()).toContain('/reclamados?tipo=pj&limit=20&offset=0'));
  });

  test.each([
    ['Nome', 'nome', 'Silva'],
    ['Razão Social', 'razao', 'XYZ'],
    ['CPF', 'cpf', '411.133'],
    ['CNPJ', 'cnpj', '11.222'],
  ])('digitar em %s só envia após a pausa, uma vez', async (label, param, valor) => {
    renderList();
    await screen.findByText('João da Silva');
    const filtrados = () => fetchedUrls().filter((u) => u.includes(`${param}=`));
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const campo = screen.getByLabelText(new RegExp(`^${label}$`, 'i'));
      for (let i = 1; i <= valor.length; i++) fireEvent.change(campo, { target: { value: valor.slice(0, i) } });
      expect(campo).toHaveValue(valor);
      act(() => vi.advanceTimersByTime(250));
      expect(filtrados()).toEqual([]);
      act(() => vi.advanceTimersByTime(50));
      await waitFor(() => expect(filtrados()).toEqual([`/reclamados?${param}=${valor}&limit=20&offset=0`]));
      expect(screen.getByTestId('location')).toHaveTextContent(`/reclamados?${param}=${valor}`);
    } finally {
      vi.useRealTimers();
    }
  });

  test('Enter num campo de texto aplica na hora, sem recarregar a página', async () => {
    renderList();
    await screen.findByText('João da Silva');
    const campo = screen.getByLabelText(/^Nome$/i);
    fireEvent.change(campo, { target: { value: 'Silva' } });
    const naoCancelado = fireEvent.keyDown(campo, { key: 'Enter' });
    expect(naoCancelado).toBe(false);
    expect(screen.getByTestId('location')).toHaveTextContent('/reclamados?nome=Silva');
    await waitFor(() => expect(fetchedUrls()).toContain('/reclamados?nome=Silva&limit=20&offset=0'));
    expect(fireEvent.submit(screen.getByRole('form', { name: 'Filtros' }))).toBe(false);
  });

  test('CNPJ digitado e Tipo trocado em seguida vão numa só requisição', async () => {
    renderList();
    await screen.findByText('João da Silva');
    fireEvent.change(screen.getByLabelText(/^CNPJ$/i), { target: { value: '11.222' } });
    fireEvent.change(screen.getByLabelText(/^Tipo$/i), { target: { value: 'pj' } });
    await waitFor(() => expect(fetchedUrls()).toContain('/reclamados?tipo=pj&cnpj=11.222&limit=20&offset=0'));
    expect(fetchedUrls().filter((u) => u.includes('cnpj=') || u.includes('tipo='))).toEqual([
      '/reclamados?tipo=pj&cnpj=11.222&limit=20&offset=0',
    ]);
  });

  test('limpar um campo traz de volta a requisição sem filtro', async () => {
    renderList('/reclamados?nome=Silva');
    await screen.findByText('João da Silva');
    const campo = screen.getByLabelText(/^Nome$/i);
    expect(campo).toHaveValue('Silva');
    fireEvent.change(campo, { target: { value: '' } });
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(/^\/reclamados$/), { timeout: 2000 });
    await waitFor(() => expect(fetchedUrls()).toContain('/reclamados?limit=20&offset=0'));
  });

  test('Limpar filtros fica visível e habilitado mesmo sem filtro', async () => {
    renderList();
    await screen.findByText('João da Silva');
    expect(screen.getByRole('button', { name: 'Limpar filtros' })).toBeEnabled();
  });

  test('Limpar filtros esvazia todos os campos, pede a lista sem filtro a partir da página 1 e limpa a URL', async () => {
    renderList('/reclamados?tipo=pj&nome=Silva&razao=XYZ&cpf=411&cnpj=11.222&page=2');
    await screen.findByText('João da Silva');
    (global.fetch as any).mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }));
    expect(screen.getByLabelText(/^Tipo$/i)).toHaveDisplayValue('Todos');
    expect(screen.getByLabelText(/^Nome$/i)).toHaveValue('');
    expect(screen.getByLabelText(/^Razão Social$/i)).toHaveValue('');
    expect(screen.getByLabelText(/^CPF$/i)).toHaveValue('');
    expect(screen.getByLabelText(/^CNPJ$/i)).toHaveValue('');
    await waitFor(() => expect(fetchedUrls()).toEqual(['/reclamados?limit=20&offset=0']));
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/reclamados$/);
  });

  test('Limpar filtros troca a entrada do histórico: Voltar sai da lista', async () => {
    renderListAfterHome('/reclamados?tipo=pf');
    await screen.findByText('João da Silva');
    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(/^\/reclamados$/));
    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(await screen.findByText('inicio-page')).toBeInTheDocument();
  });

  test('Limpar filtros com nome pendente esvazia o campo e o nome antigo não volta após a pausa', async () => {
    renderList('/reclamados?tipo=pf');
    await screen.findByText('João da Silva');
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      fireEvent.change(screen.getByLabelText(/^Nome$/i), { target: { value: 'antigo' } });
      fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }));
      expect(screen.getByLabelText(/^Nome$/i)).toHaveValue('');
      act(() => { vi.advanceTimersByTime(300); });
      await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(/^\/reclamados$/));
      expect(screen.getByLabelText(/^Nome$/i)).toHaveValue('');
      expect(fetchedUrls().some((u) => u.includes('antigo'))).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  test('próxima página grava page na URL e pede o offset seguinte', async () => {
    renderList();
    await screen.findByText('João da Silva');
    fireEvent.click(screen.getByRole('button', { name: 'Próxima página' }));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/reclamados?page=2'));
    await waitFor(() => expect(fetchedUrls()).toContain('/reclamados?limit=20&offset=20'));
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

  test('clique na linha navega para /reclamados/:reclamado_id', async () => {
    renderList();
    const cell = await screen.findByText('Empresa XYZ Ltda');
    fireEvent.click(cell.closest('tr')!);
    expect(await screen.findByText('detalhe-reclamado-page /reclamados/r2')).toBeInTheDocument();
  });

  test('quando nao ha reclamados exibe mensagem', async () => {
    global.fetch = vi.fn(() => Promise.resolve(okJson({ status: 'listado', reclamados: [], total: 0 }))) as any;
    renderList();
    expect(await screen.findByText('Nenhum reclamado encontrado.')).toBeInTheDocument();
  });
});

describe('ReclamadoList — Processos por Reclamado', () => {
  const pdf = (filename: string) =>
    new Response(new Blob(['%PDF-1.4'], { type: 'application/pdf' }), {
      status: 200,
      headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename=${filename}` },
    });

  let downloads: string[];
  let reportResponse: () => Promise<Response>;

  beforeEach(() => {
    downloads = [];
    reportResponse = () => Promise.resolve(pdf('processos_por_reclamado_r2.pdf'));
    (URL as any).createObjectURL = vi.fn(() => 'blob:fake');
    (URL as any).revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download);
    });
    global.fetch = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('/reclamados')) return Promise.resolve(okJson({ status: 'listado', reclamados: RECLAMADOS, total: 2 }));
      if (url.startsWith('/reports/')) return reportResponse();
      return Promise.resolve(okJson({ status: 'error' }, 404));
    }) as any;
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const menu = (nome: string) => screen.findByRole('button', { name: `Gerar Documento para ${nome}` });

  /** Abre o "Gerar Documento" da linha e devolve o item Processos. */
  const itemProcessos = async (nome: string) => {
    openActionMenu(await menu(nome));
    return screen.findByRole('menuitem', { name: 'Processos' });
  };

  /** Abre o "Gerar Documento" da linha e escolhe Processos. */
  const gerarProcessos = async (nome: string) => {
    fireEvent.click(await itemProcessos(nome));
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
  };

  test('cada linha tem um único "Gerar Documento" com o nome exibido do reclamado, sem Ver nem botão de relatório', async () => {
    renderList();
    for (const nome of ['João da Silva', 'Empresa XYZ Ltda']) {
      const row = (await menu(nome)).closest('tr')!;
      expect(within(row).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual([`Gerar Documento para ${nome}`]);
    }
    expect(screen.queryByRole('button', { name: 'Ver' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Processos por Reclamado/ })).not.toBeInTheDocument();
  });

  test('a coluna de ações tem o título visível "Ações"', async () => {
    renderList();
    await menu('João da Silva');
    const header = screen.getByRole('columnheader', { name: 'Ações' });
    expect(within(header).getByText('Ações')).not.toHaveClass('sr-only');
  });

  test('o gatilho da linha mostra "Gerar Documento" com o ícone de documento', async () => {
    renderList();
    const gatilho = await menu('João da Silva');
    expect(gatilho).toHaveTextContent('Gerar Documento');
    expect(gatilho.querySelector('svg')).not.toBeNull();
  });

  test('o menu tem o título "Gerar documento" e o item Processos; abrir não navega', async () => {
    renderList();
    await itemProcessos('Empresa XYZ Ltda');
    const menuEl = screen.getByRole('menu');
    expect(within(menuEl).getByText('Gerar documento')).toBeInTheDocument();
    expect(screen.getAllByRole('menuitem').map((i) => i.textContent)).toEqual(['Processos']);
    expect(screen.queryByText(/detalhe-reclamado-page/)).not.toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent('/reclamados');
  });

  test('Enter no "Gerar Documento" abre o menu e não o reclamado', async () => {
    renderList();
    fireEvent.keyDown(await menu('João da Silva'), { key: 'Enter' });
    expect(await screen.findByRole('menuitem', { name: 'Processos' })).toBeInTheDocument();
    expect(screen.queryByText(/detalhe-reclamado-page/)).not.toBeInTheDocument();
  });

  test('Processos chama o endpoint do reclamado e baixa com o nome do servidor, sem abrir o detalhe', async () => {
    renderList();
    await gerarProcessos('Empresa XYZ Ltda');
    await waitFor(() => expect(downloads).toEqual(['processos_por_reclamado_r2.pdf']));
    const call = (global.fetch as any).mock.calls.find((c: any[]) => String(c[0]).startsWith('/reports/'));
    expect(call[0]).toBe('/reports/processos-por-reclamado/r2');
    expect(call[1]).toMatchObject({ credentials: 'include' });
    expect(screen.queryByText(/detalhe-reclamado-page/)).not.toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent('/reclamados');
  });

  test('sem Content-Disposition baixa com o nome padrão', async () => {
    reportResponse = () => Promise.resolve(new Response(new Blob(['%PDF-1.4']), { status: 200, headers: { 'Content-Type': 'application/pdf' } }));
    renderList();
    await gerarProcessos('João da Silva');
    await waitFor(() => expect(downloads).toEqual(['processos_por_reclamado_r1.pdf']));
  });

  test('durante a geração só o "Gerar Documento" da linha fica ocupado e Processos fica desabilitado em todas as linhas', async () => {
    let release!: () => void;
    reportResponse = () => new Promise((r) => { release = () => r(pdf('processos_por_reclamado_r1.pdf')); });
    renderList();
    const gatilho = await menu('João da Silva');
    const outro = await menu('Empresa XYZ Ltda');
    await gerarProcessos('João da Silva');
    await waitFor(() => expect(gatilho).toHaveAttribute('aria-busy', 'true'));
    expect(outro).toHaveAttribute('aria-busy', 'false');
    expect(gatilho).toBeEnabled();

    expect(await itemProcessos('Empresa XYZ Ltda')).toHaveAttribute('aria-disabled', 'true');
    fireEvent.keyDown(screen.getByRole('menuitem', { name: 'Processos' }), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
    expect(await itemProcessos('João da Silva')).toHaveAttribute('aria-disabled', 'true');
    fireEvent.keyDown(screen.getByRole('menuitem', { name: 'Processos' }), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());

    release();
    await waitFor(() => expect(gatilho).toHaveAttribute('aria-busy', 'false'));
    expect(await itemProcessos('Empresa XYZ Ltda')).not.toHaveAttribute('aria-disabled');
  });

  test('erro do backend aparece num aviso, não acima da tabela', async () => {
    reportResponse = () => Promise.resolve(okJson({ detail: 'Nenhum processo cadastrado para este reclamado' }, 404));
    renderList();
    await gerarProcessos('João da Silva');
    const toast = await screen.findByText('Nenhum processo cadastrado para este reclamado');
    expect(toast.closest('[data-tone]')).toHaveAttribute('data-tone', 'error');
    expect(screen.queryByText(/^Erro:/)).not.toBeInTheDocument();
    expect(downloads).toEqual([]);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Gerar Documento para João da Silva' })).toHaveAttribute('aria-busy', 'false'));
  });

  test('sem detail no erro mostra a mensagem padrão no aviso', async () => {
    reportResponse = () => Promise.resolve(new Response('', { status: 500 }));
    renderList();
    await gerarProcessos('João da Silva');
    expect(await screen.findByText('Erro ao gerar relatório de processos por reclamado')).toBeInTheDocument();
  });

  test('401 durante o download redireciona para /login', async () => {
    const assign = vi.fn();
    vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, assign } as any);
    reportResponse = () => Promise.resolve(okJson({ detail: 'não autenticado' }, 401));
    renderList();
    await gerarProcessos('João da Silva');
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/login'));
  });
});
