import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import App from '../../App';
import { RelatoriosPage } from './RelatoriosPage';
import { ToastProvider } from '../../ui/Toast';
import { useAuth } from '../auth/useAuth';
import { queryClient as appQueryClient } from '../../lib/queryClient';

vi.mock('../auth/useAuth', () => ({
  AuthProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useAuth: vi.fn(),
}));

const okJson = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });

const PROCESSOS = [
  {
    processo_id: 'p1', id_cliente: 'c1', id_reclamado: 'r1', numero_processo: '0001234-56.2026.8.06.0001',
    nome_cliente: 'Maria da Silva', nome_reclamado: 'CONSTRUTORA ALFA LTDA',
    data_autua: '2026-01-10', valor_causa: '15000.50', id_area: 'Trabalhista', id_rito: 'Ordinario', status: 'Em Andamento',
  },
  {
    // Assistente: a API omite valor_causa.
    processo_id: 'p2', id_cliente: 'c2', id_reclamado: 'r2', numero_processo: '0009999-99.2026.8.06.0001',
    nome_cliente: 'José Pereira', nome_reclamado: 'João Empregador',
    data_autua: '2026-02-20', id_area: 'Civel', id_rito: 'Sumario', status: 'Cadastrado',
  },
];

const CLIENTES = [
  { cliente_id: 'c1', nome_completo: 'Maria da Silva', cpf: '529.982.247-25' },
  { cliente_id: 'c2', nome_completo: 'José Pereira', cpf: '111.444.777-35' },
];

const RECLAMADOS = [
  { reclamado_id: 'r1', tipo: 'pj', razao: 'CONSTRUTORA ALFA LTDA', nome: null, cnpj: '11.222.333/0001-81', cpf: null },
  { reclamado_id: 'r2', tipo: 'pf', razao: null, nome: 'João Empregador', cnpj: null, cpf: '123.456.789-09' },
];

let processosResponse: { processos: unknown[]; total: number };
let reportResponse: () => Promise<Response>;

beforeEach(() => {
  processosResponse = { processos: PROCESSOS, total: 45 };
  reportResponse = () => new Promise<Response>(() => {}); // PDF ainda sendo gerado
  appQueryClient.clear();
  vi.mocked(useAuth).mockReturnValue({
    user: { user_id: 'u1', nome: 'Dra Ana', role: 'user' },
    isAuthenticated: true, loading: false, logoutError: null,
    login: vi.fn(), logout: vi.fn(),
  } as any);
  global.fetch = vi.fn((input: RequestInfo | URL) => {
    const url = new URL(String(input), 'http://localhost');
    if (url.pathname === '/vinculos/me') {
      return Promise.resolve(okJson({ status: 'listado', vinculos: [{ vinculo_id: 'v1', user_id: 'u1', escritorio_id: 'esc-1', role: 'advogado' }] }));
    }
    if (url.pathname.startsWith('/escritorios/')) {
      return Promise.resolve(okJson({ status: 'consultado', escritorio: { escritorio_id: 'esc-1', razao_social: 'X', nome_fantasia: 'Escritório Principal', cnpj: '' } }));
    }
    if (url.pathname === '/processos') return Promise.resolve(okJson({ status: 'listado', ...processosResponse }));
    if (url.pathname === '/reports/processos') return reportResponse();
    if (url.pathname === '/clientes') {
      const nome = url.searchParams.get('nome_completo')?.toLowerCase();
      const cpf = url.searchParams.get('cpf');
      const clientes = CLIENTES.filter((c) =>
        (!nome || c.nome_completo.toLowerCase().includes(nome)) && (!cpf || c.cpf.replace(/\D/g, '').includes(cpf)));
      return Promise.resolve(okJson({ status: 'listado', clientes, total: clientes.length }));
    }
    if (url.pathname.startsWith('/clientes/')) {
      const c = CLIENTES.find((x) => x.cliente_id === url.pathname.split('/')[2]);
      return Promise.resolve(c ? okJson({ status: 'consultado', cliente: { ...c, id: c.cliente_id } }) : okJson({ detail: 'cliente nao encontrado' }, 404));
    }
    if (url.pathname === '/reclamados') {
      const nome = url.searchParams.get('nome')?.toLowerCase();
      const razao = url.searchParams.get('razao')?.toLowerCase();
      const cpf = url.searchParams.get('cpf');
      const cnpj = url.searchParams.get('cnpj');
      const has = (v: string | null | undefined, q?: string | null) => !q || (v ?? '').toLowerCase().includes(q);
      const hasDoc = (v: string | null | undefined, q?: string | null) => !q || (!!v && v.replace(/\D/g, '').includes(q));
      const reclamados = RECLAMADOS.filter((r) =>
        has(r.nome, nome) && has(r.razao, razao) && hasDoc(r.cpf, cpf) && hasDoc(r.cnpj, cnpj));
      return Promise.resolve(okJson({ status: 'listado', reclamados, total: reclamados.length }));
    }
    if (url.pathname.startsWith('/reclamados/')) {
      const r = RECLAMADOS.find((x) => x.reclamado_id === url.pathname.split('/')[2]);
      return Promise.resolve(r ? okJson({ status: 'consultado', reclamado: { ...r, id: r.reclamado_id } }) : okJson({ detail: 'reclamado nao encontrado' }, 404));
    }
    return Promise.resolve(okJson({ status: 'listado' }));
  }) as any;
});

const requests = (path: string): string[] =>
  vi.mocked(global.fetch).mock.calls
    .map(([u]) => decodeURIComponent(String(u)))
    .filter((u) => u === path || u.startsWith(`${path}?`) || u.startsWith(`${path}/`));

const processosRequests = (): string[] =>
  vi.mocked(global.fetch).mock.calls
    .map(([u]) => decodeURIComponent(String(u)))
    .filter((u) => u.startsWith('/processos'));

const reportRequests = (): string[] =>
  vi.mocked(global.fetch).mock.calls
    .map(([u]) => decodeURIComponent(String(u)))
    .filter((u) => u.startsWith('/reports/'));

const LocationProbe: React.FC = () => {
  const location = useLocation();
  return <div data-testid="location">{location.pathname + location.search}</div>;
};

function renderPage(url = '/relatorios') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <MemoryRouter initialEntries={[url]}>
          <Routes>
            <Route path="/relatorios" element={<><RelatoriosPage /><LocationProbe /></>} />
            <Route path="/processos/:id" element={<div>detalhe-page</div>} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

const location = () => screen.getByTestId('location').textContent ?? '';

describe('Relatórios', () => {
  test('advogado abre Relatórios pelo link da barra lateral', async () => {
    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <App />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole('link', { name: 'Relatórios' }));
    expect(await screen.findByRole('heading', { name: 'Relatórios' })).toBeInTheDocument();
    expect(await screen.findByText('0001234-56.2026.8.06.0001')).toBeInTheDocument();
    expect(screen.queryByLabelText('Entidade')).not.toBeInTheDocument();
  });

  test('sem filtros lista os Processos do escritório com nomes das partes e o total', async () => {
    renderPage();
    const table = await screen.findByRole('table', { name: 'Processos' });
    expect(await within(table).findByText('0001234-56.2026.8.06.0001')).toBeInTheDocument();
    expect(processosRequests()).toEqual(['/processos?limit=20&offset=0']);

    for (const header of ['Número CNJ', 'Cliente', 'Reclamado', 'Área', 'Rito', 'Data de autuação', 'Valor da causa', 'Status']) {
      expect(within(table).getByRole('columnheader', { name: header })).toBeInTheDocument();
    }
    const linhas = within(table).getAllByRole('row').slice(1);
    expect(linhas[0]).toHaveTextContent('Maria da Silva');
    expect(linhas[0]).toHaveTextContent('CONSTRUTORA ALFA LTDA');
    expect(linhas[1]).toHaveTextContent('José Pereira');
    expect(linhas[1]).toHaveTextContent('João Empregador');
    expect(linhas[1]).toHaveTextContent('—');
    expect(screen.getByRole('navigation', { name: 'Paginação' })).toHaveTextContent('45 registros');
  });

  test('a URL restaura os filtros e a página da tabela', async () => {
    renderPage('/relatorios?area=Civel&rito=Sumario&data_autuacao_de=2025-01-01&data_autuacao_ate=2025-12-31&page=2');
    await screen.findByText('0001234-56.2026.8.06.0001');

    expect(screen.getByLabelText('Área')).toHaveValue('Civel');
    expect(screen.getByLabelText('Rito')).toHaveValue('Sumario');
    expect(screen.getByLabelText('De')).toHaveValue('2025-01-01');
    expect(screen.getByLabelText('Até')).toHaveValue('2025-12-31');
    expect(processosRequests()).toEqual([
      '/processos?area=Civel&rito=Sumario&data_autuacao_de=2025-01-01&data_autuacao_ate=2025-12-31&limit=20&offset=20',
    ]);
  });

  test('mudar um filtro grava na URL, volta à página 1 e refaz a consulta', async () => {
    renderPage('/relatorios?page=2');
    await screen.findByText('0001234-56.2026.8.06.0001');

    fireEvent.change(screen.getByLabelText('Área'), { target: { value: 'Trabalhista' } });

    await waitFor(() => expect(location()).toBe('/relatorios?area=Trabalhista'));
    await waitFor(() => expect(processosRequests()).toContain('/processos?area=Trabalhista&limit=20&offset=0'));

    fireEvent.change(screen.getByLabelText('Área'), { target: { value: '' } });
    await waitFor(() => expect(location()).toBe('/relatorios'));
  });

  test('De depois de Até mostra erro no campo e não consulta', async () => {
    renderPage();
    await screen.findByText('0001234-56.2026.8.06.0001');

    fireEvent.change(screen.getByLabelText('De'), { target: { value: '2025-12-31' } });
    await waitFor(() => expect(location()).toBe('/relatorios?data_autuacao_de=2025-12-31'));
    fireEvent.change(screen.getByLabelText('Até'), { target: { value: '2025-01-01' } });

    expect(await screen.findByText(/não pode ser posterior/)).toBeInTheDocument();
    expect(screen.getByLabelText('Até')).toHaveAttribute('aria-invalid', 'true');
    expect(location()).toBe('/relatorios?data_autuacao_de=2025-12-31');
    expect(processosRequests().some((u) => u.includes('data_autuacao_ate'))).toBe(false);
  });

  test('com o erro De depois de Até, Gerar PDF fica desabilitado até o intervalo ser corrigido', async () => {
    renderPage();
    await screen.findByText('0001234-56.2026.8.06.0001');

    fireEvent.change(screen.getByLabelText('De'), { target: { value: '2025-12-31' } });
    fireEvent.change(screen.getByLabelText('Até'), { target: { value: '2025-01-01' } });
    await screen.findByText(/não pode ser posterior/);

    expect(screen.getByRole('button', { name: 'Gerar PDF' })).toBeDisabled();

    fireEvent.change(screen.getByLabelText('Até'), { target: { value: '2026-01-01' } });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Gerar PDF' })).toBeEnabled());
  });

  test('clicar numa linha abre o detalhe do Processo', async () => {
    renderPage();
    fireEvent.click(await screen.findByText('0001234-56.2026.8.06.0001'));
    expect(await screen.findByText('detalhe-page')).toBeInTheDocument();
  });

  test('sem resultado mostra o estado vazio', async () => {
    processosResponse = { processos: [], total: 0 };
    renderPage('/relatorios?area=Penal');
    expect(await screen.findByText('Nenhum processo encontrado para os filtros informados.')).toBeInTheDocument();
  });

  test('Gerar PDF pede /reports/processos com os mesmos filtros da tabela e mostra "Gerando..."', async () => {
    const filtros = 'area=Civel&rito=Sumario&data_autuacao_de=2025-01-01&data_autuacao_ate=2025-12-31';
    renderPage(`/relatorios?${filtros}&page=2`);
    await screen.findByText('0001234-56.2026.8.06.0001');

    fireEvent.click(screen.getByRole('button', { name: 'Gerar PDF' }));

    const botao = await screen.findByRole('button', { name: 'Gerando...' });
    expect(botao).toBeDisabled();
    expect(reportRequests()).toEqual([`/reports/processos?${filtros}`]);
    expect(processosRequests()).toEqual([`/processos?${filtros}&limit=20&offset=20`]);
  });

  test('Gerar PDF leva o Cliente e o Reclamado escolhidos', async () => {
    renderPage('/relatorios?id_cliente=c1&id_reclamado=r1&area=Trabalhista');
    await screen.findByText('0001234-56.2026.8.06.0001');

    fireEvent.click(screen.getByRole('button', { name: 'Gerar PDF' }));

    await waitFor(() => expect(reportRequests()).toEqual([
      '/reports/processos?id_cliente=c1&id_reclamado=r1&area=Trabalhista',
    ]));
  });

  test('Gerar PDF sem filtros pede o relatório de todos os Processos', async () => {
    renderPage();
    await screen.findByText('0001234-56.2026.8.06.0001');

    fireEvent.click(screen.getByRole('button', { name: 'Gerar PDF' }));

    await waitFor(() => expect(reportRequests()).toEqual(['/reports/processos']));
  });

  test('falha ao gerar o PDF aparece num aviso em português e libera o botão', async () => {
    reportResponse = () => Promise.resolve(
      okJson({ detail: 'Nenhum processo encontrado para os filtros informados' }, 404),
    );
    renderPage();
    await screen.findByText('0001234-56.2026.8.06.0001');

    fireEvent.click(screen.getByRole('button', { name: 'Gerar PDF' }));

    expect(await screen.findByText('Nenhum processo encontrado para os filtros informados')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Gerar PDF' })).toBeEnabled();
  });

  test('Gerar PDF fica desabilitado sem resultado', async () => {
    processosResponse = { processos: [], total: 0 };
    renderPage('/relatorios?area=Penal');
    await screen.findByText('Nenhum processo encontrado para os filtros informados.');
    expect(screen.getByRole('button', { name: 'Gerar PDF' })).toBeDisabled();
  });

  test('digitar no Cliente busca no servidor e escolher grava id_cliente na URL', async () => {
    renderPage();
    await screen.findByText('0001234-56.2026.8.06.0001');

    const cliente = screen.getByRole('combobox', { name: 'Cliente' });
    fireEvent.focus(cliente);
    fireEvent.change(cliente, { target: { value: 'mar' } });

    await waitFor(() => expect(requests('/clientes')).toContain('/clientes?nome_completo=mar&limit=20'));
    fireEvent.click(await screen.findByRole('option', { name: 'Maria da Silva — ***.***.***-25' }));

    await waitFor(() => expect(location()).toBe('/relatorios?id_cliente=c1'));
    await waitFor(() => expect(processosRequests()).toContain('/processos?id_cliente=c1&limit=20&offset=0'));
    expect(cliente).toHaveValue('Maria da Silva — ***.***.***-25');
  });

  test('Reclamado busca por documento em CPF e CNPJ e combina com Cliente e Área', async () => {
    renderPage('/relatorios?id_cliente=c1&area=Trabalhista');
    await screen.findByText('0001234-56.2026.8.06.0001');

    const reclamado = screen.getByRole('combobox', { name: 'Reclamado' });
    fireEvent.focus(reclamado);
    fireEvent.change(reclamado, { target: { value: '11.222' } });

    await waitFor(() => {
      expect(requests('/reclamados')).toContain('/reclamados?cpf=11222&limit=20');
      expect(requests('/reclamados')).toContain('/reclamados?cnpj=11222&limit=20');
    });
    fireEvent.click(await screen.findByRole('option', { name: 'CONSTRUTORA ALFA LTDA — **.***.***/****-81' }));

    await waitFor(() => expect(location()).toBe('/relatorios?id_cliente=c1&area=Trabalhista&id_reclamado=r1'));
    await waitFor(() => expect(processosRequests())
      .toContain('/processos?id_cliente=c1&id_reclamado=r1&area=Trabalhista&limit=20&offset=0'));
  });

  test('Reclamado busca o texto em nome e razão social', async () => {
    renderPage();
    await screen.findByText('0001234-56.2026.8.06.0001');

    const reclamado = screen.getByRole('combobox', { name: 'Reclamado' });
    fireEvent.focus(reclamado);
    fireEvent.change(reclamado, { target: { value: 'joão' } });

    await waitFor(() => {
      expect(requests('/reclamados')).toContain('/reclamados?nome=joão&limit=20');
      expect(requests('/reclamados')).toContain('/reclamados?razao=joão&limit=20');
    });
    expect(await screen.findByRole('option', { name: 'João Empregador — ***.***.***-09' })).toBeInTheDocument();
  });

  test('Cliente busca por CPF', async () => {
    renderPage();
    await screen.findByText('0001234-56.2026.8.06.0001');

    const cliente = screen.getByRole('combobox', { name: 'Cliente' });
    fireEvent.focus(cliente);
    fireEvent.change(cliente, { target: { value: '111.444' } });

    await waitFor(() => expect(requests('/clientes')).toContain('/clientes?cpf=111444&limit=20'));
    expect(await screen.findByRole('option', { name: 'José Pereira — ***.***.***-35' })).toBeInTheDocument();
  });

  test('a URL com ids mostra o rótulo das partes nos seletores', async () => {
    renderPage('/relatorios?id_cliente=c2&id_reclamado=r1');
    await screen.findByText('0001234-56.2026.8.06.0001');

    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Cliente' }))
      .toHaveValue('José Pereira — ***.***.***-35'));
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Reclamado' }))
      .toHaveValue('CONSTRUTORA ALFA LTDA — **.***.***/****-81'));
    expect(processosRequests()).toEqual(['/processos?id_cliente=c2&id_reclamado=r1&limit=20&offset=0']);
  });

  test('apagar o texto do Cliente tira o filtro e amplia o resultado', async () => {
    renderPage('/relatorios?id_cliente=c1&area=Civel');
    const cliente = screen.getByRole('combobox', { name: 'Cliente' });
    await waitFor(() => expect(cliente).toHaveValue('Maria da Silva — ***.***.***-25'));

    fireEvent.change(cliente, { target: { value: '' } });

    await waitFor(() => expect(location()).toBe('/relatorios?area=Civel'));
    await waitFor(() => expect(processosRequests()).toContain('/processos?area=Civel&limit=20&offset=0'));
  });

  test('id de parte de outro Escritório não mostra rótulo nem dados', async () => {
    processosResponse = { processos: [], total: 0 };
    renderPage('/relatorios?id_cliente=outro-escritorio');

    expect(await screen.findByText('Nenhum processo encontrado para os filtros informados.')).toBeInTheDocument();
    await waitFor(() => expect(requests('/clientes')).toContain('/clientes/outro-escritorio'));
    expect(screen.getByRole('combobox', { name: 'Cliente' })).toHaveValue('');
    expect(processosRequests()).toEqual(['/processos?id_cliente=outro-escritorio&limit=20&offset=0']);
  });
});
