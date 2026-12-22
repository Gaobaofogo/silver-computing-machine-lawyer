import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { vi, beforeEach, afterEach } from 'vitest';
import Dashboard from './Dashboard';
import { useCurrentOffice } from '../../contexts/OfficeContext';

vi.mock('../../contexts/OfficeContext', () => ({
  useCurrentOffice: vi.fn(),
  // Marca os links que passaram por useOfficeLink.
  useOfficeLink: () => (to: string) => `${to}${to.includes('?') ? '&' : '?'}escritorio_id=o1`,
  OfficeProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

const okJson = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });

const PAINEL = {
  status: 'ok',
  totais: { processos: 12, clientes: 7, reclamados: 3, movimentos: 41 },
  por_status: { Cadastrado: 4, 'Em Andamento': 5, Concluido: 2, Arquivado: 1 },
  sem_numero: 3,
};

const PAINEL_VAZIO = {
  status: 'ok',
  totais: { processos: 0, clientes: 0, reclamados: 0, movimentos: 0 },
  por_status: { Cadastrado: 0, 'Em Andamento': 0, Concluido: 0, Arquivado: 0 },
  sem_numero: 0,
};

const mockApi = (...responses: Array<() => Promise<Response>>) => {
  let call = 0;
  global.fetch = vi.fn(() => responses[Math.min(call++, responses.length - 1)]()) as any;
};

const requestedPaths = (): string[] =>
  vi.mocked(global.fetch).mock.calls.map(([input]) => new URL(String(input), 'http://localhost').pathname);

beforeEach(() => {
  vi.mocked(useCurrentOffice).mockReturnValue({
    offices: [],
    currentOffice: { escritorio_id: 'o1', razao_social: 'Escritório 1', nome_fantasia: 'Escritório A', cnpj: '12.345.678/0001-12', endereco: 'Av. 1', telefone: '(11) 1111-1111', email: 'contato@escritorioa.com', responsavel_id: 'u1' },
    currentVinculo: { vinculo_id: 'v1', user_id: 'u1', escritorio_id: 'o1', role: 'advogado', created_at: null },
    loading: false,
    error: null,
    setCurrentOffice: async () => {},
    refresh: async () => {},
  } as any);
  mockApi(() => Promise.resolve(okJson(PAINEL)));
});

afterEach(() => {
  vi.clearAllMocks();
});

const renderDash = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/dashboard']}>
        <Dashboard />
      </MemoryRouter>
    </QueryClientProvider>
  );
};

const hrefOf = async (name: string | RegExp) => (await screen.findByRole('link', { name })).getAttribute('href');

describe('Dashboard', () => {
  test('faz uma única requisição, a /painel', async () => {
    renderDash();
    await screen.findByRole('link', { name: 'Processos: 12' });

    expect(requestedPaths()).toEqual(['/painel']);
  });

  test('mostra o título e os atalhos de criação', async () => {
    renderDash();

    expect(screen.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeInTheDocument();
    expect(await hrefOf('Novo Processo')).toBe('/processos/novo?escritorio_id=o1');
    expect(await hrefOf('Novo Cliente')).toBe('/clientes/novo?escritorio_id=o1');
    expect(await hrefOf('Novo Reclamado')).toBe('/reclamados/novo?escritorio_id=o1');
  });

  test('mostra as seções com blocos na ordem final, sem as vazias', async () => {
    renderDash();
    await screen.findByRole('link', { name: 'Processos: 12' });

    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'Precisa de atenção',
      'Visão geral',
    ]);
  });

  test('os quatro totais levam às listas', async () => {
    renderDash();
    await screen.findByRole('link', { name: 'Processos: 12' });

    expect(await hrefOf('Processos: 12')).toBe('/processos?escritorio_id=o1');
    expect(await hrefOf('Clientes: 7')).toBe('/clientes?escritorio_id=o1');
    expect(await hrefOf('Reclamados: 3')).toBe('/reclamados?escritorio_id=o1');
    expect(await hrefOf('Movimentações: 41')).toBe('/movimentacoes?escritorio_id=o1');
  });

  test('Processos por status: uma contagem por status com o rótulo do badge, ligando à lista filtrada', async () => {
    renderDash();
    await screen.findByRole('link', { name: 'Processos: 12' });

    expect(await hrefOf('Cadastrado: 4')).toBe('/processos?status=Cadastrado&escritorio_id=o1');
    expect(await hrefOf('Em Andamento: 5')).toBe('/processos?status=Em+Andamento&escritorio_id=o1');
    expect(await hrefOf('Concluído: 2')).toBe('/processos?status=Concluido&escritorio_id=o1');
    expect(await hrefOf('Arquivado: 1')).toBe('/processos?status=Arquivado&escritorio_id=o1');
    expect(within(screen.getByRole('link', { name: 'Concluído: 2' })).getByText('Concluído')).toHaveAttribute('data-tone', 'success');
  });

  test('Processos sem número CNJ mostra a contagem e leva à lista filtrada', async () => {
    renderDash();
    
    expect(await hrefOf(/3 processos sem número CNJ/)).toBe('/processos?sem_numero=true&escritorio_id=o1');
  });

  test('Processos sem número CNJ em zero diz que todos têm número', async () => {
    mockApi(() => Promise.resolve(okJson({ ...PAINEL, sem_numero: 0 })));
    renderDash();

    expect(await screen.findByText('Todos os processos têm número CNJ.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /sem número CNJ/ })).not.toBeInTheDocument();
  });

  test('"Processos Recentes" não existe mais', async () => {
    renderDash();
    await screen.findByRole('link', { name: 'Processos: 12' });

    expect(screen.queryByText('Processos Recentes')).not.toBeInTheDocument();
  });

  test('mostra um esqueleto por bloco enquanto carrega', () => {
    mockApi(() => new Promise<Response>(() => {}));
    renderDash();

    expect(screen.getAllByTestId('skeleton')).toHaveLength(3);
  });

  test('com erro mostra uma mensagem e "Tentar novamente" refaz a requisição', async () => {
    mockApi(
      () => Promise.resolve(okJson({ detail: 'falhou' }, 500)),
      () => Promise.resolve(okJson(PAINEL)),
    );
    renderDash();

    fireEvent.click(await screen.findByRole('button', { name: 'Tentar novamente' }));

    expect(await screen.findByRole('link', { name: 'Processos: 12' })).toBeInTheDocument();
    expect(requestedPaths()).toEqual(['/painel', '/painel']);
  });

  test('escritório sem registros mostra o estado vazio com os três atalhos', async () => {
    mockApi(() => Promise.resolve(okJson(PAINEL_VAZIO)));
    renderDash();

    expect(await screen.findByText('Ainda não há registros neste escritório.')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 2 })).not.toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Novo Processo' }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: 'Novo Cliente' }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: 'Novo Reclamado' }).length).toBeGreaterThan(0);
  });
});
