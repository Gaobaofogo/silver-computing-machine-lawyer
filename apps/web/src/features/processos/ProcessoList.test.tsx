import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation, useNavigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { vi, beforeEach, afterEach } from 'vitest';
import { ProcessoList } from './ProcessoList';
import { ToastProvider } from '../../ui/Toast';
import { ApiError, apiDownload } from '../../lib/api';

vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return { ...actual, apiDownload: vi.fn() };
});
const download = vi.mocked(apiDownload);

const okJson = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });

const PROCESSOS = [
  { processo_id: 'p1', id_cliente: 'c1', id_reclamado: 'r1', numero_processo: '0001234-56.2026.8.06.0001',
    nome_cliente: 'Maria da Silva', nome_reclamado: 'CONSTRUTORA ALFA LTDA',
    data_autua: '2026-01-10', valor_causa: '15000.50', id_area: 'Trabalhista', id_rito: 'Ordinario',
    status: 'Em Andamento', observacao: null, created_at: '2026-01-10T10:00:00-03:00', updated_at: '2026-01-10T10:00:00-03:00' },
  { processo_id: 'p2', id_cliente: 'c2', id_reclamado: 'r2', numero_processo: '0009999-99.2026.8.06.0001',
    nome_cliente: 'José Pereira', nome_reclamado: 'João Empregador',
    data_autua: '2026-02-20', valor_causa: null, id_area: 'Civel', id_rito: 'Sumario',
    status: 'Cadastrado', observacao: null, created_at: '2026-02-20T10:00:00-03:00', updated_at: '2026-02-20T10:00:00-03:00' },
  { processo_id: 'p3', id_cliente: 'c3', id_reclamado: 'r3', numero_processo: '0007777-77.2026.8.06.0001',
    data_autua: null, valor_causa: '1.00', id_area: 'Penal', id_rito: 'Especial',
    status: 'Concluido', observacao: null, created_at: '2026-03-01T10:00:00-03:00', updated_at: '2026-03-01T10:00:00-03:00' },
  { processo_id: 'p4', id_cliente: 'c4', id_reclamado: 'r4', numero_processo: '0008888-88.2026.8.06.0001',
    data_autua: null, valor_causa: '2.00', id_area: 'Penal', id_rito: 'Especial',
    status: 'Arquivado', observacao: null, created_at: '2026-03-02T10:00:00-03:00', updated_at: '2026-03-02T10:00:00-03:00' },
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

const LocationProbe: React.FC = () => {
  const location = useLocation();
  return <div data-testid="location">{location.pathname + location.search}</div>;
};

const fetchedUrls = (): string[] => (global.fetch as any).mock.calls.map((c: any[]) => decodeURIComponent(String(c[0])));

const requests = (path: string): string[] =>
  fetchedUrls().filter((u) => u === path || u.startsWith(`${path}?`) || u.startsWith(`${path}/`));

const processosRequests = (): string[] => fetchedUrls().filter((u) => u.startsWith('/processos'));

const location = () => screen.getByTestId('location').textContent ?? '';

const renderList = (url = '/processos') => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/processos" element={<><ProcessoList /><LocationProbe /></>} />
          <Route path="/processos/:id" element={<div>detalhe-page</div>} />
        </Routes>
      </MemoryRouter>
      </ToastProvider>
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
      <ToastProvider>
      <MemoryRouter initialEntries={['/inicio', url]} initialIndex={1}>
        <Routes>
          <Route path="/inicio" element={<div>inicio-page</div>} />
          <Route path="/processos" element={<><ProcessoList /><LocationProbe /><Back /></>} />
        </Routes>
      </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>
  );
};

describe('ProcessoList', () => {
  beforeEach(() => {
    processosResponse = { processos: PROCESSOS, total: 45 };
    global.fetch = vi.fn((input: RequestInfo | URL) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/processos') return Promise.resolve(okJson({ status: 'listado', ...processosResponse }));
      if (url.pathname === '/clientes') {
        const nome = url.searchParams.get('nome_completo')?.toLowerCase();
        const cpf = url.searchParams.get('cpf');
        const clientes = CLIENTES.filter((c) =>
          (!nome || c.nome_completo.toLowerCase().includes(nome)) && (!cpf || c.cpf.replace(/\D/g, '').includes(cpf)));
        return Promise.resolve(okJson({ status: 'listado', clientes, total: clientes.length }));
      }
      if (url.pathname.startsWith('/clientes/')) {
        const c = CLIENTES.find((x) => x.cliente_id === url.pathname.split('/')[2]);
        return Promise.resolve(c ? okJson({ status: 'consultado', cliente: c }) : okJson({ detail: 'cliente nao encontrado' }, 404));
      }
      if (url.pathname === '/reclamados') {
        const nome = url.searchParams.get('nome')?.toLowerCase();
        const razao = url.searchParams.get('razao')?.toLowerCase();
        const cpf = url.searchParams.get('cpf');
        const cnpj = url.searchParams.get('cnpj');
        const has = (v: string | null, q?: string | null) => !q || (v ?? '').toLowerCase().includes(q);
        const hasDoc = (v: string | null, q?: string | null) => !q || (!!v && v.replace(/\D/g, '').includes(q));
        const reclamados = RECLAMADOS.filter((r) =>
          has(r.nome, nome) && has(r.razao, razao) && hasDoc(r.cpf, cpf) && hasDoc(r.cnpj, cnpj));
        return Promise.resolve(okJson({ status: 'listado', reclamados, total: reclamados.length }));
      }
      if (url.pathname.startsWith('/reclamados/')) {
        const r = RECLAMADOS.find((x) => x.reclamado_id === url.pathname.split('/')[2]);
        return Promise.resolve(r ? okJson({ status: 'consultado', reclamado: r }) : okJson({ detail: 'reclamado nao encontrado' }, 404));
      }
      return Promise.resolve(okJson({ status: 'error' }, 404));
    }) as any;
  });
  afterEach(() => {
    vi.restoreAllMocks();
    download.mockReset();
  });

  test('pede a primeira página com limit/offset e mostra o total', async () => {
    renderList();
    expect(await screen.findByText('0001234-56.2026.8.06.0001')).toBeInTheDocument();
    expect(fetchedUrls()).toContain('/processos?limit=20&offset=0');
    const nav = screen.getByRole('navigation', { name: 'Paginação' });
    expect(nav).toHaveTextContent('45 registros');
    expect(nav).toHaveTextContent('Página 1 de 3');
  });

  test('filtros e página iniciais vêm da URL', async () => {
    renderList('/processos?area=Trabalhista&rito=Ordinario&page=2');
    expect(await screen.findByText('0001234-56.2026.8.06.0001')).toBeInTheDocument();
    expect(screen.getByLabelText(/^Área$/i)).toHaveValue('Trabalhista');
    expect(screen.getByLabelText(/^Rito$/i)).toHaveValue('Ordinario');
    expect(fetchedUrls()).toContain('/processos?area=Trabalhista&rito=Ordinario&limit=20&offset=20');
    expect(screen.getByRole('navigation', { name: 'Paginação' })).toHaveTextContent('Página 2 de 3');
  });

  test('a URL restaura as datas e a página da tabela', async () => {
    renderList('/processos?area=Civel&rito=Sumario&data_autuacao_de=2025-01-01&data_autuacao_ate=2025-12-31&page=2');
    await screen.findByText('0001234-56.2026.8.06.0001');
    expect(screen.getByLabelText('De')).toHaveValue('2025-01-01');
    expect(screen.getByLabelText('Até')).toHaveValue('2025-12-31');
    expect(processosRequests()).toEqual([
      '/processos?area=Civel&rito=Sumario&data_autuacao_de=2025-01-01&data_autuacao_ate=2025-12-31&limit=20&offset=20',
    ]);
  });

  test('mudar a Área aplica na hora: grava na URL, volta à página 1 e refaz a consulta', async () => {
    renderList('/processos?page=3');
    await screen.findByText('0001234-56.2026.8.06.0001');
    expect(screen.queryByRole('button', { name: /filtrar/i })).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Área'), { target: { value: 'Penal' } });

    await waitFor(() => expect(location()).toBe('/processos?area=Penal'));
    await waitFor(() => expect(processosRequests()).toContain('/processos?area=Penal&limit=20&offset=0'));

    fireEvent.change(screen.getByLabelText('Área'), { target: { value: '' } });
    await waitFor(() => expect(location()).toBe('/processos'));
  });

  test('Rito, De e Até aplicam na hora e vão para a URL', async () => {
    renderList();
    await screen.findByText('0001234-56.2026.8.06.0001');

    fireEvent.change(screen.getByLabelText('Rito'), { target: { value: 'Sumario' } });
    await waitFor(() => expect(location()).toBe('/processos?rito=Sumario'));
    fireEvent.change(screen.getByLabelText('De'), { target: { value: '2025-01-01' } });
    await waitFor(() => expect(location()).toBe('/processos?rito=Sumario&data_autuacao_de=2025-01-01'));
    fireEvent.change(screen.getByLabelText('Até'), { target: { value: '2025-12-31' } });

    await waitFor(() => expect(location())
      .toBe('/processos?rito=Sumario&data_autuacao_de=2025-01-01&data_autuacao_ate=2025-12-31'));
    await waitFor(() => expect(processosRequests())
      .toContain('/processos?rito=Sumario&data_autuacao_de=2025-01-01&data_autuacao_ate=2025-12-31&limit=20&offset=0'));
  });

  test('De depois de Até mostra erro no campo e não consulta', async () => {
    renderList();
    await screen.findByText('0001234-56.2026.8.06.0001');

    fireEvent.change(screen.getByLabelText('De'), { target: { value: '2025-12-31' } });
    await waitFor(() => expect(location()).toBe('/processos?data_autuacao_de=2025-12-31'));
    fireEvent.change(screen.getByLabelText('Até'), { target: { value: '2025-01-01' } });

    expect(await screen.findByText('A data "De" não pode ser posterior à data "Até".')).toBeInTheDocument();
    expect(screen.getByLabelText('Até')).toHaveAttribute('aria-invalid', 'true');
    expect(location()).toBe('/processos?data_autuacao_de=2025-12-31');
    expect(processosRequests().some((u) => u.includes('data_autuacao_ate'))).toBe(false);
  });

  test('digitar no Cliente busca no servidor por nome e escolher grava id_cliente, volta à página 1 e refaz a consulta', async () => {
    renderList('/processos?page=2');
    await screen.findByText('0001234-56.2026.8.06.0001');

    const cliente = screen.getByRole('combobox', { name: 'Cliente' });
    fireEvent.focus(cliente);
    fireEvent.change(cliente, { target: { value: 'mar' } });

    await waitFor(() => expect(requests('/clientes')).toContain('/clientes?nome_completo=mar&limit=20'));
    fireEvent.click(await screen.findByRole('option', { name: 'Maria da Silva — ***.***.***-25' }));

    await waitFor(() => expect(location()).toBe('/processos?id_cliente=c1'));
    await waitFor(() => expect(processosRequests()).toContain('/processos?id_cliente=c1&limit=20&offset=0'));
    expect(cliente).toHaveValue('Maria da Silva — ***.***.***-25');
  });

  test('Cliente busca por CPF', async () => {
    renderList();
    await screen.findByText('0001234-56.2026.8.06.0001');

    const cliente = screen.getByRole('combobox', { name: 'Cliente' });
    fireEvent.focus(cliente);
    fireEvent.change(cliente, { target: { value: '111.444' } });

    await waitFor(() => expect(requests('/clientes')).toContain('/clientes?cpf=111444&limit=20'));
    expect(await screen.findByRole('option', { name: 'José Pereira — ***.***.***-35' })).toBeInTheDocument();
  });

  test('Reclamado busca o texto em nome e razão social', async () => {
    renderList();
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

  test('Reclamado busca por documento em CPF e CNPJ e combina com Cliente e Área', async () => {
    renderList('/processos?id_cliente=c1&area=Trabalhista');
    await screen.findByText('0001234-56.2026.8.06.0001');

    const reclamado = screen.getByRole('combobox', { name: 'Reclamado' });
    fireEvent.focus(reclamado);
    fireEvent.change(reclamado, { target: { value: '11.222' } });

    await waitFor(() => {
      expect(requests('/reclamados')).toContain('/reclamados?cpf=11222&limit=20');
      expect(requests('/reclamados')).toContain('/reclamados?cnpj=11222&limit=20');
    });
    fireEvent.click(await screen.findByRole('option', { name: 'CONSTRUTORA ALFA LTDA — **.***.***/****-81' }));

    await waitFor(() => expect(location()).toBe('/processos?id_cliente=c1&area=Trabalhista&id_reclamado=r1'));
    await waitFor(() => expect(processosRequests())
      .toContain('/processos?id_cliente=c1&id_reclamado=r1&area=Trabalhista&limit=20&offset=0'));
  });

  test('a URL com ids mostra o rótulo das partes nos seletores', async () => {
    renderList('/processos?id_cliente=c2&id_reclamado=r1&page=2');
    await screen.findByText('0001234-56.2026.8.06.0001');

    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Cliente' }))
      .toHaveValue('José Pereira — ***.***.***-35'));
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Reclamado' }))
      .toHaveValue('CONSTRUTORA ALFA LTDA — **.***.***/****-81'));
    expect(processosRequests()).toEqual(['/processos?id_cliente=c2&id_reclamado=r1&limit=20&offset=20']);
  });

  test('apagar o texto do Cliente tira o filtro e amplia o resultado', async () => {
    renderList('/processos?id_cliente=c1&area=Civel');
    const cliente = screen.getByRole('combobox', { name: 'Cliente' });
    await waitFor(() => expect(cliente).toHaveValue('Maria da Silva — ***.***.***-25'));

    fireEvent.change(cliente, { target: { value: '' } });

    await waitFor(() => expect(location()).toBe('/processos?area=Civel'));
    await waitFor(() => expect(processosRequests()).toContain('/processos?area=Civel&limit=20&offset=0'));
  });

  test('id de parte de outro Escritório não mostra rótulo nem dados', async () => {
    processosResponse = { processos: [], total: 0 };
    renderList('/processos?id_cliente=outro-escritorio');

    expect(await screen.findByText('Nenhum processo encontrado para os filtros informados.')).toBeInTheDocument();
    await waitFor(() => expect(requests('/clientes')).toContain('/clientes/outro-escritorio'));
    expect(screen.getByRole('combobox', { name: 'Cliente' })).toHaveValue('');
    expect(processosRequests()).toEqual(['/processos?id_cliente=outro-escritorio&limit=20&offset=0']);
  });

  test('Limpar filtros fica visível e habilitado mesmo sem filtro', async () => {
    renderList();
    await screen.findByText('0001234-56.2026.8.06.0001');
    expect(screen.getByRole('button', { name: 'Limpar filtros' })).toBeEnabled();
  });

  test('Limpar filtros esvazia seletores, Área, Rito e datas, pede a lista sem filtro a partir da página 1 e limpa a URL', async () => {
    renderList('/processos?id_cliente=c2&id_reclamado=r1&area=Civel&rito=Sumario'
      + '&data_autuacao_de=2025-01-01&data_autuacao_ate=2025-12-31&page=2');
    await screen.findByText('0001234-56.2026.8.06.0001');
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Cliente' }))
      .toHaveValue('José Pereira — ***.***.***-35'));
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Reclamado' }))
      .toHaveValue('CONSTRUTORA ALFA LTDA — **.***.***/****-81'));
    (global.fetch as any).mockClear();

    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }));

    await waitFor(() => expect(location()).toBe('/processos'));
    await waitFor(() => expect(processosRequests()).toEqual(['/processos?limit=20&offset=0']));
    expect(screen.getByRole('combobox', { name: 'Cliente' })).toHaveValue('');
    expect(screen.getByRole('combobox', { name: 'Reclamado' })).toHaveValue('');
    expect(screen.getByLabelText('Área')).toHaveDisplayValue('Todas');
    expect(screen.getByLabelText('Rito')).toHaveDisplayValue('Todos');
    expect(screen.getByLabelText('De')).toHaveValue('');
    expect(screen.getByLabelText('Até')).toHaveValue('');
  });

  test('Limpar filtros apaga o texto digitado nos seletores sem escolher opção', async () => {
    renderList('/processos?area=Civel');
    await screen.findByText('0001234-56.2026.8.06.0001');
    const cliente = screen.getByRole('combobox', { name: 'Cliente' });
    const reclamado = screen.getByRole('combobox', { name: 'Reclamado' });
    fireEvent.change(cliente, { target: { value: 'mar' } });
    fireEvent.change(reclamado, { target: { value: 'alfa' } });

    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }));

    await waitFor(() => expect(location()).toBe('/processos'));
    expect(screen.getByRole('combobox', { name: 'Cliente' })).toHaveValue('');
    expect(screen.getByRole('combobox', { name: 'Reclamado' })).toHaveValue('');
  });

  test('Limpar filtros tira o erro De depois de Até, esvazia as datas e libera Gerar PDF', async () => {
    renderList();
    await screen.findByText('0001234-56.2026.8.06.0001');
    fireEvent.change(screen.getByLabelText('De'), { target: { value: '2025-12-31' } });
    fireEvent.change(screen.getByLabelText('Até'), { target: { value: '2025-01-01' } });
    await screen.findByText(/não pode ser posterior/);
    expect(screen.getByRole('button', { name: 'Gerar PDF' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }));

    await waitFor(() => expect(screen.queryByText(/não pode ser posterior/)).not.toBeInTheDocument());
    expect(screen.getByLabelText('De')).toHaveValue('');
    expect(screen.getByLabelText('Até')).toHaveValue('');
    expect(screen.getByLabelText('Até')).not.toHaveAttribute('aria-invalid', 'true');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Gerar PDF' })).toBeEnabled());
    expect(location()).toBe('/processos');
  });

  test('Limpar filtros troca a entrada do histórico: Voltar sai da lista', async () => {
    renderListAfterHome('/processos?area=Civel');
    await screen.findByText('0001234-56.2026.8.06.0001');
    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }));
    await waitFor(() => expect(location()).toBe('/processos'));
    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(await screen.findByText('inicio-page')).toBeInTheDocument();
  });

  test('próxima página grava page na URL e pede o offset seguinte', async () => {
    renderList();
    await screen.findByText('0001234-56.2026.8.06.0001');
    fireEvent.click(screen.getByRole('button', { name: 'Próxima página' }));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/processos?page=2'));
    await waitFor(() => expect(fetchedUrls()).toContain('/processos?limit=20&offset=20'));
  });

  test('StatusProcesso aparece como badge com o tom e o rótulo do domínio', async () => {
    renderList();
    await screen.findByText('0001234-56.2026.8.06.0001');
    const badges = screen.getAllByTestId('status-badge');
    expect(badges.map((b) => [b.textContent, b.getAttribute('data-tone')])).toEqual([
      ['Em Andamento', 'warning'],
      ['Cadastrado', 'info'],
      ['Concluído', 'success'],
      ['Arquivado', 'neutral'],
    ]);
  });

  test('quando não há processos exibe o estado vazio', async () => {
    processosResponse = { processos: [], total: 0 };
    renderList();
    expect(await screen.findByText('Nenhum processo encontrado para os filtros informados.')).toBeInTheDocument();
  });

  test('mostra as colunas do relatório com rótulos, nomes das partes, datas e valores formatados', async () => {
    renderList();
    const table = await screen.findByRole('table', { name: 'Processos' });
    await within(table).findByText('0001234-56.2026.8.06.0001');
    for (const header of ['Número CNJ', 'Cliente', 'Reclamado', 'Área', 'Rito', 'Data de autuação', 'Valor da causa', 'Status']) {
      expect(within(table).getByRole('columnheader', { name: header })).toBeInTheDocument();
    }
    const linhas = within(table).getAllByRole('row').slice(1);
    expect(linhas[0]).toHaveTextContent('Maria da Silva');
    expect(linhas[0]).toHaveTextContent('CONSTRUTORA ALFA LTDA');
    expect(linhas[0]).toHaveTextContent('Ordinário');
    expect(linhas[0]).toHaveTextContent('10/01/2026');
    expect(linhas[0]).toHaveTextContent(/R\$\s15\.000,50/);
    expect(linhas[1]).toHaveTextContent('José Pereira');
    expect(linhas[1]).toHaveTextContent('João Empregador');
    expect(linhas[1]).toHaveTextContent('Cível');
    expect(linhas[1]).toHaveTextContent('20/02/2026');
    // valor ausente → travessão
    expect(linhas[1]).toHaveTextContent('—');
  });

  test('"Gerar PDF" fica à esquerda de "Novo Processo" na toolbar e cada linha tem o seu "Exportar PDF"', async () => {
    renderList();
    await screen.findByText('0001234-56.2026.8.06.0001');
    const novo = screen.getByRole('button', { name: 'Novo Processo' });
    const gerar = screen.getByRole('button', { name: 'Gerar PDF' });
    const toolbar = novo.parentElement as HTMLElement;
    expect(within(toolbar).getAllByRole('button').map((b) => b.textContent)).toEqual(['Gerar PDF', 'Novo Processo']);
    expect(screen.queryByRole('button', { name: 'Exportar CSV' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Exportar PDF' })).not.toBeInTheDocument();
    const table = screen.getByRole('table', { name: 'Processos' });
    const rowButtons = within(table).getAllByRole('button', { name: /^Exportar PDF do processo / });
    expect(rowButtons.map((b) => b.getAttribute('aria-label'))).toEqual(
      PROCESSOS.map((p) => `Exportar PDF do processo ${p.numero_processo}`));
  });

  test('"Exportar PDF" da linha baixa o relatório daquele processo e não navega', async () => {
    download.mockResolvedValue(undefined);
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    renderList();
    await screen.findByText('0001234-56.2026.8.06.0001');
    fireEvent.click(screen.getByRole('button', { name: 'Exportar PDF do processo 0009999-99.2026.8.06.0001' }));
    await waitFor(() => expect(download).toHaveBeenCalledWith('/reports/processo/p2', 'processo_p2.pdf'));
    expect(download).toHaveBeenCalledTimes(1);
    expect(print).not.toHaveBeenCalled();
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/processos$/);
    expect(screen.queryByText('detalhe-page')).not.toBeInTheDocument();
  });

  test('durante a geração a linha mostra "Gerando..." e todos os botões da linha ficam bloqueados', async () => {
    let release!: () => void;
    download.mockImplementation(() => new Promise<void>((r) => { release = r; }));
    renderList();
    await screen.findByText('0001234-56.2026.8.06.0001');
    const botao = screen.getByRole('button', { name: 'Exportar PDF do processo 0001234-56.2026.8.06.0001' });
    const table = screen.getByRole('table', { name: 'Processos' });
    fireEvent.click(botao);
    await waitFor(() => expect(botao).toHaveTextContent('Gerando...'));
    expect(botao).toHaveAttribute('aria-busy', 'true');
    expect(screen.getAllByText('Gerando...')).toHaveLength(1);
    const rowButtons = within(table).getAllByRole('button', { name: /^Exportar PDF do processo / });
    expect(rowButtons).toHaveLength(PROCESSOS.length);
    rowButtons.forEach((b) => expect(b).toBeDisabled());
    release();
    await waitFor(() => expect(botao).toHaveTextContent('Exportar PDF'));
    expect(botao).toHaveAttribute('aria-busy', 'false');
    rowButtons.forEach((b) => expect(b).toBeEnabled());
  });

  test('erro do backend aparece num alert acima da tabela e some no próximo clique', async () => {
    download.mockRejectedValueOnce(new ApiError(404, { detail: 'Processo não encontrado' }));
    renderList();
    await screen.findByText('0001234-56.2026.8.06.0001');
    const botao = screen.getByRole('button', { name: 'Exportar PDF do processo 0001234-56.2026.8.06.0001' });
    fireEvent.click(botao);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Processo não encontrado');
    const table = screen.getByRole('table', { name: 'Processos' });
    expect(alert.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await waitFor(() => expect(botao).toBeEnabled());

    let release!: () => void;
    download.mockImplementationOnce(() => new Promise<void>((r) => { release = r; }));
    fireEvent.click(botao);
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    release();
    await waitFor(() => expect(botao).toBeEnabled());
  });

  test('erro sem detail mostra a mensagem padrão', async () => {
    download.mockRejectedValueOnce(new ApiError(500, null));
    renderList();
    await screen.findByText('0001234-56.2026.8.06.0001');
    fireEvent.click(screen.getByRole('button', { name: 'Exportar PDF do processo 0001234-56.2026.8.06.0001' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/^Erro ao gerar o relatório do processo\.$/);
  });

  test('Gerar PDF pede /reports/processos com os mesmos filtros da tabela e mostra "Gerando..."', async () => {
    let release!: () => void;
    download.mockImplementation(() => new Promise<void>((r) => { release = r; }));
    const filtros = 'area=Civel&rito=Sumario&data_autuacao_de=2025-01-01&data_autuacao_ate=2025-12-31';
    renderList(`/processos?${filtros}&page=2`);
    await screen.findByText('0001234-56.2026.8.06.0001');

    fireEvent.click(screen.getByRole('button', { name: 'Gerar PDF' }));

    const botao = await screen.findByRole('button', { name: 'Gerando...' });
    expect(botao).toBeDisabled();
    expect(botao).toHaveAttribute('aria-busy', 'true');
    fireEvent.click(botao);
    expect(download).toHaveBeenCalledTimes(1);
    expect(download).toHaveBeenCalledWith(`/reports/processos?${filtros}`, 'relatorio_processos.pdf');
    expect(processosRequests()).toEqual([`/processos?${filtros}&limit=20&offset=20`]);
    release();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Gerar PDF' })).toBeEnabled());
  });

  test('Gerar PDF leva o Cliente e o Reclamado escolhidos', async () => {
    download.mockResolvedValue(undefined);
    renderList('/processos?id_cliente=c1&id_reclamado=r1&area=Trabalhista');
    await screen.findByText('0001234-56.2026.8.06.0001');

    fireEvent.click(screen.getByRole('button', { name: 'Gerar PDF' }));

    await waitFor(() => expect(download).toHaveBeenCalledWith(
      '/reports/processos?id_cliente=c1&id_reclamado=r1&area=Trabalhista', 'relatorio_processos.pdf'));
  });

  test('Gerar PDF só com o Cliente leva só o Cliente', async () => {
    download.mockResolvedValue(undefined);
    renderList('/processos?id_cliente=c2');
    await screen.findByText('0001234-56.2026.8.06.0001');

    fireEvent.click(screen.getByRole('button', { name: 'Gerar PDF' }));

    await waitFor(() => expect(download).toHaveBeenCalledWith('/reports/processos?id_cliente=c2', 'relatorio_processos.pdf'));
  });

  test('Gerar PDF sem filtros pede o relatório de todos os Processos', async () => {
    download.mockResolvedValue(undefined);
    renderList();
    await screen.findByText('0001234-56.2026.8.06.0001');

    fireEvent.click(screen.getByRole('button', { name: 'Gerar PDF' }));

    await waitFor(() => expect(download).toHaveBeenCalledWith('/reports/processos', 'relatorio_processos.pdf'));
  });

  test('falha ao gerar o PDF aparece num aviso em português e libera o botão', async () => {
    download.mockRejectedValueOnce(new ApiError(404, { detail: 'Nenhum processo encontrado para os filtros informados' }));
    renderList();
    await screen.findByText('0001234-56.2026.8.06.0001');

    fireEvent.click(screen.getByRole('button', { name: 'Gerar PDF' }));

    expect(await screen.findByText('Nenhum processo encontrado para os filtros informados')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Gerar PDF' })).toBeEnabled());
    // O erro da lista é toast, não o alert das linhas.
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  test('falha sem detail mostra a mensagem padrão do relatório de processos', async () => {
    download.mockRejectedValueOnce(new ApiError(500, null));
    renderList();
    await screen.findByText('0001234-56.2026.8.06.0001');

    fireEvent.click(screen.getByRole('button', { name: 'Gerar PDF' }));

    expect(await screen.findByText('Erro ao gerar o relatório de processos.')).toBeInTheDocument();
  });

  test('Gerar PDF fica desabilitado sem resultado', async () => {
    processosResponse = { processos: [], total: 0 };
    renderList('/processos?area=Penal');
    await screen.findByText('Nenhum processo encontrado para os filtros informados.');
    expect(screen.getByRole('button', { name: 'Gerar PDF' })).toBeDisabled();
  });

  test('Gerar PDF fica desabilitado enquanto a tabela carrega', async () => {
    let responder!: () => void;
    const fetchBase = global.fetch;
    global.fetch = vi.fn((input: RequestInfo | URL) => {
      if (String(input).startsWith('/processos')) {
        return new Promise<Response>((r) => { responder = () => r(fetchBase(input) as unknown as Response); });
      }
      return fetchBase(input);
    }) as any;
    renderList();
    await waitFor(() => expect(responder).toBeDefined());
    expect(screen.getByRole('button', { name: 'Gerar PDF' })).toBeDisabled();
    responder();
    await screen.findByText('0001234-56.2026.8.06.0001');
    expect(screen.getByRole('button', { name: 'Gerar PDF' })).toBeEnabled();
  });

  test('com o erro De depois de Até, Gerar PDF fica desabilitado até o intervalo ser corrigido', async () => {
    renderList();
    await screen.findByText('0001234-56.2026.8.06.0001');

    fireEvent.change(screen.getByLabelText('De'), { target: { value: '2025-12-31' } });
    fireEvent.change(screen.getByLabelText('Até'), { target: { value: '2025-01-01' } });
    await screen.findByText(/não pode ser posterior/);

    expect(screen.getByRole('button', { name: 'Gerar PDF' })).toBeDisabled();

    fireEvent.change(screen.getByLabelText('Até'), { target: { value: '2026-01-01' } });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Gerar PDF' })).toBeEnabled());
  });

  test('enquanto "Gerar PDF" roda, os "Exportar PDF" das linhas ficam bloqueados', async () => {
    let release!: () => void;
    download.mockImplementation(() => new Promise<void>((r) => { release = r; }));
    renderList();
    await screen.findByText('0001234-56.2026.8.06.0001');
    const table = screen.getByRole('table', { name: 'Processos' });

    fireEvent.click(screen.getByRole('button', { name: 'Gerar PDF' }));
    await screen.findByRole('button', { name: 'Gerando...' });

    const rowButtons = within(table).getAllByRole('button', { name: /^Exportar PDF do processo / });
    rowButtons.forEach((b) => {
      expect(b).toBeDisabled();
      expect(b).toHaveTextContent('Exportar PDF');
    });
    release();
    await waitFor(() => rowButtons.forEach((b) => expect(b).toBeEnabled()));
    expect(download).toHaveBeenCalledTimes(1);
  });

  test('enquanto uma linha exporta, "Gerar PDF" fica bloqueado', async () => {
    let release!: () => void;
    download.mockImplementation(() => new Promise<void>((r) => { release = r; }));
    renderList();
    await screen.findByText('0001234-56.2026.8.06.0001');

    fireEvent.click(screen.getByRole('button', { name: 'Exportar PDF do processo 0001234-56.2026.8.06.0001' }));

    const gerar = screen.getByRole('button', { name: 'Gerar PDF' });
    await waitFor(() => expect(gerar).toBeDisabled());
    expect(gerar).toHaveAttribute('aria-busy', 'false');
    release();
    await waitFor(() => expect(gerar).toBeEnabled());
    expect(download).toHaveBeenCalledTimes(1);
  });

  describe('Status e Sem número CNJ', () => {
    test('Status oferece Todos, Ativos e cada StatusProcesso', async () => {
      renderList();
      await screen.findByText('0001234-56.2026.8.06.0001');
      const status = screen.getByLabelText('Status');
      expect(within(status).getAllByRole('option').map((o) => [o.textContent, (o as HTMLOptionElement).value]))
        .toEqual([
          ['Todos', ''],
          ['Ativos', 'ativos'],
          ['Cadastrado', 'Cadastrado'],
          ['Em Andamento', 'Em Andamento'],
          ['Concluído', 'Concluido'],
          ['Arquivado', 'Arquivado'],
        ]);
      expect(status).toHaveDisplayValue('Todos');
    });

    test('escolher o Status aplica na hora: grava na URL, volta à página 1 e refaz a consulta', async () => {
      renderList('/processos?page=3');
      await screen.findByText('0001234-56.2026.8.06.0001');

      fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'Em Andamento' } });

      await waitFor(() => expect(location()).toBe('/processos?status=Em+Andamento'));
      await waitFor(() => expect(processosRequests()).toContain('/processos?status=Em+Andamento&limit=20&offset=0'));

      fireEvent.change(screen.getByLabelText('Status'), { target: { value: '' } });
      await waitFor(() => expect(location()).toBe('/processos'));
    });

    test('marcar Sem número CNJ aplica na hora e desmarcar tira o filtro', async () => {
      renderList('/processos?area=Civel&page=2');
      await screen.findByText('0001234-56.2026.8.06.0001');
      const semNumero = screen.getByRole('checkbox', { name: 'Sem número CNJ' });
      expect(semNumero).not.toBeChecked();

      fireEvent.click(semNumero);

      await waitFor(() => expect(location()).toBe('/processos?area=Civel&sem_numero=true'));
      await waitFor(() => expect(processosRequests()).toContain('/processos?area=Civel&sem_numero=true&limit=20&offset=0'));

      fireEvent.click(semNumero);
      await waitFor(() => expect(location()).toBe('/processos?area=Civel'));
    });

    test('mudar o filtro troca a entrada do histórico: Voltar sai da lista', async () => {
      renderListAfterHome('/processos');
      await screen.findByText('0001234-56.2026.8.06.0001');

      fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'ativos' } });
      await waitFor(() => expect(location()).toBe('/processos?status=ativos'));
      fireEvent.click(screen.getByRole('checkbox', { name: 'Sem número CNJ' }));
      await waitFor(() => expect(location()).toBe('/processos?status=ativos&sem_numero=true'));

      fireEvent.click(screen.getByRole('button', { name: 'Voltar' }));
      expect(await screen.findByText('inicio-page')).toBeInTheDocument();
    });

    test('a URL com status=ativos e área preenche os campos e consulta com os dois filtros', async () => {
      renderList('/processos?status=ativos&area=Trabalhista');
      await screen.findByText('0001234-56.2026.8.06.0001');

      expect(screen.getByLabelText('Status')).toHaveDisplayValue('Ativos');
      expect(screen.getByLabelText('Área')).toHaveValue('Trabalhista');
      expect(processosRequests()).toEqual(['/processos?area=Trabalhista&status=ativos&limit=20&offset=0']);
    });

    test('a URL com sem_numero=true marca a caixa', async () => {
      renderList('/processos?sem_numero=true');
      await screen.findByText('0001234-56.2026.8.06.0001');

      expect(screen.getByRole('checkbox', { name: 'Sem número CNJ' })).toBeChecked();
      expect(processosRequests()).toEqual(['/processos?sem_numero=true&limit=20&offset=0']);
    });

    test('Limpar filtros volta o Status para Todos e desmarca Sem número CNJ', async () => {
      renderList('/processos?status=Concluido&sem_numero=true&page=2');
      await screen.findByText('0001234-56.2026.8.06.0001');
      (global.fetch as any).mockClear();

      fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }));

      await waitFor(() => expect(location()).toBe('/processos'));
      await waitFor(() => expect(processosRequests()).toEqual(['/processos?limit=20&offset=0']));
      expect(screen.getByLabelText('Status')).toHaveDisplayValue('Todos');
      expect(screen.getByRole('checkbox', { name: 'Sem número CNJ' })).not.toBeChecked();
    });

    test('Gerar PDF leva o Status e o Sem número CNJ', async () => {
      download.mockResolvedValue(undefined);
      renderList('/processos?status=ativos&sem_numero=true&rito=Sumario');
      await screen.findByText('0001234-56.2026.8.06.0001');

      fireEvent.click(screen.getByRole('button', { name: 'Gerar PDF' }));

      await waitFor(() => expect(download).toHaveBeenCalledWith(
        '/reports/processos?rito=Sumario&status=ativos&sem_numero=true', 'relatorio_processos.pdf'));
    });
  });

  test('clique na linha navega para /processos/:id', async () => {
    renderList();
    const cell = await screen.findByText('0001234-56.2026.8.06.0001');
    fireEvent.click(cell.closest('tr')!);
    expect(await screen.findByText('detalhe-page')).toBeInTheDocument();
  });
});
