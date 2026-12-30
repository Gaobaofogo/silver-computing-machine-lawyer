import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { vi, beforeEach, afterEach } from 'vitest';
import Dashboard from './Dashboard';
import { useCurrentOffice } from '../../contexts/OfficeContext';
import { useAuth } from '../auth/useAuth';
import { ToastProvider } from '../../ui/Toast';
import type { BuscaStatus } from '../publicacoes/buscaStatus';
import { buscaStatus } from '../publicacoes/publicacoesTestUtils';

vi.mock('../auth/useAuth', () => ({ useAuth: vi.fn() }));

vi.mock('../../contexts/OfficeContext', () => ({
  useCurrentOffice: vi.fn(),
  // Marca os links que passaram por useOfficeLink.
  useOfficeLink: () => (to: string) => `${to}${to.includes('?') ? '&' : '?'}escritorio_id=o1`,
  OfficeProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

const okJson = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });

const ULTIMAS_MOVIMENTACOES = [
  {
    movimento_id: 'm1', processo_id: 'p1', numero_processo: '0001234-64.2026.8.06.0001',
    data_movimento: '2026-12-20', tipo: 'Audiência', status_anterior: 'Cadastrado', status_novo: 'Em Andamento',
  },
  {
    movimento_id: 'm2', processo_id: 'p2', numero_processo: null,
    data_movimento: '2026-12-05', tipo: 'Juntada', status_anterior: null, status_novo: null,
  },
];

const PAINEL = {
  status: 'ok',
  totais: { processos: 12, clientes: 7, reclamados: 3, movimentos: 41 },
  por_status: { Cadastrado: 4, 'Em Andamento': 5, Concluido: 2, Arquivado: 1 },
  publicacoes: { pendentes: 5, nao_lidas: 2 },
  sem_numero: 3,
  parados: {
    dias: 30,
    total: 12,
    processos: [
      {
        processo_id: 'p1', numero_processo: '0001234-64.2026.8.06.0001', status: 'Em Andamento',
        nome_cliente: 'Maria da Silva', nome_reclamado: 'ALFA LTDA',
        ultima_movimentacao: '2026-08-14', referencia: '2026-08-14', dias_parado: 130,
      },
      {
        processo_id: 'p2', numero_processo: null, status: 'Cadastrado',
        nome_cliente: 'João Souza', nome_reclamado: 'BETA SA',
        ultima_movimentacao: null, referencia: '2026-10-01', dias_parado: 82,
      },
    ],
  },
  ultimas_movimentacoes: ULTIMAS_MOVIMENTACOES,
  valor_ativo: '1234567.5',
  por_area: [
    { area: 'Trabalhista', total: 6 },
    { area: 'Civel', total: 2 },
    { area: 'Previdenciario', total: 1 },
    { area: 'Tributario', total: 0 },
    { area: 'Penal', total: 0 },
  ],
  novos_por_mes: [
    '2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06',
    '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12',
  ].map((mes) => ({ mes, total: { '2026-02': 1, '2026-04': 5, '2026-12': 3 }[mes] ?? 0 })),
};

const SEM_PARADOS = { dias: 30, total: 0, processos: [] };

const PAINEL_VAZIO = {
  status: 'ok',
  totais: { processos: 0, clientes: 0, reclamados: 0, movimentos: 0 },
  por_status: { Cadastrado: 0, 'Em Andamento': 0, Concluido: 0, Arquivado: 0 },
  publicacoes: { pendentes: 0, nao_lidas: 0 },
  sem_numero: 0,
  parados: SEM_PARADOS,
  ultimas_movimentacoes: [],
  por_area: [
    { area: 'Trabalhista', total: 0 },
    { area: 'Civel', total: 0 },
    { area: 'Previdenciario', total: 0 },
    { area: 'Tributario', total: 0 },
    { area: 'Penal', total: 0 },
  ],
  novos_por_mes: [
    '2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06',
    '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12',
  ].map((mes) => ({ mes, total: 0 })),
};

/** Resposta de `/publicacoes/busca`; as de `mockApi` são as das outras rotas, em ordem. */
let respostaDaBusca: () => Response;

const mockApi = (...responses: Array<() => Promise<Response>>) => {
  let call = 0;
  global.fetch = vi.fn(async (input: RequestInfo | URL) => (
    pathOf(input) === '/publicacoes/busca'
      ? respostaDaBusca()
      : responses[Math.min(call++, responses.length - 1)]()
  )) as any;
};

const pathOf = (input: unknown): string => new URL(String(input), 'http://localhost').pathname;

const requestedPaths = (): string[] =>
  vi.mocked(global.fetch).mock.calls.map(([input]) => pathOf(input));

beforeEach(() => {
  vi.mocked(useAuth).mockReturnValue({ user: { user_id: 'u1', nome: 'Ana', role: 'advogado' } } as any);
  vi.mocked(useCurrentOffice).mockReturnValue({
    offices: [],
    currentOffice: { escritorio_id: 'o1', razao_social: 'Escritório 1', nome_fantasia: 'Escritório A', cnpj: '12.345.678/0001-12', endereco: 'Av. 1', telefone: '(11) 1111-1111', email: 'contato@escritorioa.com', responsavel_id: 'u1' },
    currentVinculo: { vinculo_id: 'v1', user_id: 'u1', escritorio_id: 'o1', role: 'advogado', created_at: null },
    loading: false,
    error: null,
    setCurrentOffice: async () => {},
    refresh: async () => {},
  } as any);
  respostaDaBusca = () => okJson({ status: 'ok', busca: buscaStatus() });
  mockApi(() => Promise.resolve(okJson(PAINEL)));
});

afterEach(() => {
  vi.clearAllMocks();
});

const renderDash = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <MemoryRouter initialEntries={['/dashboard']}>
          <Dashboard />
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>
  );
};

const hrefOf = async (name: string | RegExp) => (await screen.findByRole('link', { name })).getAttribute('href');

describe('Dashboard', () => {
  test('pede só o painel e, para o bloco Publicações, o status da busca', async () => {
    renderDash();
    await screen.findByRole('link', { name: 'Processos: 12' });

    expect(requestedPaths()).toEqual(['/painel', '/publicacoes/busca']);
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
      'Atividade recente',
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

    expect(await hrefOf('Cadastrado: 4 processos')).toBe('/processos?status=Cadastrado&escritorio_id=o1');
    expect(await hrefOf('Em Andamento: 5 processos')).toBe('/processos?status=Em+Andamento&escritorio_id=o1');
    expect(await hrefOf('Concluído: 2 processos')).toBe('/processos?status=Concluido&escritorio_id=o1');
    expect(await hrefOf('Arquivado: 1 processo')).toBe('/processos?status=Arquivado&escritorio_id=o1');
    expect(within(screen.getByRole('link', { name: 'Concluído: 2 processos' })).getByText('Concluído')).toHaveAttribute('data-tone', 'success');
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

  test('Valor total em causa mostra o valor_ativo em reais', async () => {
    renderDash();

    const bloco = (await screen.findByRole('heading', { level: 3, name: 'Valor total em causa' })).parentElement!;
    expect(within(bloco).getByText(/^R\$\s1\.234\.567,50$/)).toBeInTheDocument();
  });

  test('sem valor_ativo na resposta (assistente) o bloco Valor total em causa não aparece', async () => {
    const { valor_ativo: _omitido, ...semValor } = PAINEL;
    mockApi(() => Promise.resolve(okJson(semValor)));
    renderDash();
    await screen.findByRole('link', { name: 'Processos: 12' });

    expect(screen.queryByText('Valor total em causa')).not.toBeInTheDocument();
    expect(screen.queryByText(/R\$/)).not.toBeInTheDocument();
  });

  test('Processos ativos por Área: uma barra por Área, com o total, ligando à lista de ativos da Área', async () => {
    renderDash();
    const bloco = (await screen.findByRole('heading', { level: 3, name: 'Processos ativos por Área' })).parentElement!;

    const barras = within(bloco).getAllByRole('link');
    expect(barras.map((a) => [a.getAttribute('aria-label'), a.getAttribute('href')])).toEqual([
      ['Trabalhista: 6 processos ativos', '/processos?area=Trabalhista&status=ativos&escritorio_id=o1'],
      ['Cível: 2 processos ativos', '/processos?area=Civel&status=ativos&escritorio_id=o1'],
      ['Previdenciário: 1 processo ativo', '/processos?area=Previdenciario&status=ativos&escritorio_id=o1'],
      ['Tributário: 0 processos ativos', '/processos?area=Tributario&status=ativos&escritorio_id=o1'],
      ['Penal: 0 processos ativos', '/processos?area=Penal&status=ativos&escritorio_id=o1'],
    ]);
    expect(await hrefOf('Trabalhista: 6 processos ativos')).toBe('/processos?area=Trabalhista&status=ativos&escritorio_id=o1');
    expect(within(bloco).getByText('Cível')).toBeInTheDocument();
    expect(within(bloco).getByText('6')).toBeInTheDocument();
  });

  test('Novos processos por mês: uma coluna por mês, ligando à lista pela data de autuação do mês', async () => {
    renderDash();
    const bloco = (await screen.findByRole('heading', { level: 3, name: 'Novos processos por mês' })).parentElement!;

    const colunas = within(bloco).getAllByRole('link');
    expect(colunas).toHaveLength(12);
    const porNome = Object.fromEntries(colunas.map((a) => [a.getAttribute('aria-label'), a.getAttribute('href')]));
    expect(porNome).toMatchObject({
      'janeiro de 2026: 0 processos': '/processos?data_autuacao_de=2026-01-01&data_autuacao_ate=2026-01-31&escritorio_id=o1',
      'fevereiro de 2026: 1 processo': '/processos?data_autuacao_de=2026-02-01&data_autuacao_ate=2026-02-28&escritorio_id=o1',
      'abril de 2026: 5 processos': '/processos?data_autuacao_de=2026-04-01&data_autuacao_ate=2026-04-30&escritorio_id=o1',
      'dezembro de 2026: 3 processos': '/processos?data_autuacao_de=2026-12-01&data_autuacao_ate=2026-12-31&escritorio_id=o1',
    });
    expect(colunas[11]).toHaveAccessibleName('dezembro de 2026: 3 processos');
    expect(within(bloco).getByText('dez/2026')).toBeInTheDocument();
    expect(within(bloco).getByText('5')).toBeInTheDocument();
    expect(within(bloco).getByText(/sem data de autuação não entram/i)).toBeInTheDocument();
  });

  test('Novos processos por mês: fevereiro de ano bissexto vai até o dia 29', async () => {
    const meses = [
      '2027-03', '2027-04', '2027-05', '2027-06', '2027-07', '2027-08',
      '2027-09', '2027-10', '2027-11', '2027-12', '2028-01', '2028-02',
    ];
    mockApi(() => Promise.resolve(okJson({ ...PAINEL, novos_por_mes: meses.map((mes) => ({ mes, total: 2 })) })));
    renderDash();

    expect(await hrefOf('fevereiro de 2028: 2 processos')).toBe(
      '/processos?data_autuacao_de=2028-02-01&data_autuacao_ate=2028-02-29&escritorio_id=o1',
    );
    expect(await hrefOf('setembro de 2027: 2 processos')).toBe(
      '/processos?data_autuacao_de=2027-09-01&data_autuacao_ate=2027-09-30&escritorio_id=o1',
    );
  });

  test('"Processos Recentes" não existe mais', async () => {
    renderDash();
    await screen.findByRole('link', { name: 'Processos: 12' });

    expect(screen.queryByText('Processos Recentes')).not.toBeInTheDocument();
  });

  test('mostra um esqueleto por bloco enquanto carrega', () => {
    mockApi(() => new Promise<Response>(() => {}));
    renderDash();

    expect(screen.getAllByTestId('skeleton')).toHaveLength(9);
  });

  test('com erro mostra uma mensagem e "Tentar novamente" refaz a requisição', async () => {
    mockApi(
      () => Promise.resolve(okJson({ detail: 'falhou' }, 500)),
      () => Promise.resolve(okJson(PAINEL)),
    );
    renderDash();

    fireEvent.click(await screen.findByRole('button', { name: 'Tentar novamente' }));

    expect(await screen.findByRole('link', { name: 'Processos: 12' })).toBeInTheDocument();
    expect(requestedPaths()).toEqual(['/painel', '/painel', '/publicacoes/busca']);
  });

  test('escritório sem registros mostra o estado vazio com os três atalhos', async () => {
    mockApi(() => Promise.resolve(okJson(PAINEL_VAZIO)));
    renderDash();

    expect(await screen.findByText('Ainda não há registros neste escritório.')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 2 })).not.toBeInTheDocument();
    expect(requestedPaths()).toEqual(['/painel']);
    // Uma vez só: no estado vazio, não também no cabeçalho.
    expect(screen.getAllByRole('link', { name: 'Novo Processo' })).toHaveLength(1);
    expect(screen.getAllByRole('link', { name: 'Novo Cliente' })).toHaveLength(1);
    expect(screen.getAllByRole('link', { name: 'Novo Reclamado' })).toHaveLength(1);
  });

  describe('Publicações', () => {
    const bloco = async () =>
      (await screen.findByRole('heading', { level: 3, name: 'Publicações' })).parentElement!;
    const comNumeros = (pendentes: number, nao_lidas: number) =>
      mockApi(() => Promise.resolve(okJson({ ...PAINEL, publicacoes: { pendentes, nao_lidas } })));
    const comBusca = (campos: Partial<BuscaStatus>) => {
      respostaDaBusca = () => okJson({ status: 'ok', busca: buscaStatus(campos) });
    };

    test('é o primeiro bloco de "Precisa de atenção"', async () => {
      renderDash();
      await bloco();

      const secao = screen.getByRole('heading', { level: 2, name: 'Precisa de atenção' }).parentElement!;
      expect(within(secao).getAllByRole('heading', { level: 3 })[0]).toHaveTextContent('Publicações');
    });

    test('cada número abre a lista já filtrada', async () => {
      renderDash();

      expect(await hrefOf('5 publicações pendentes')).toBe('/publicacoes?escritorio_id=o1');
      expect(await hrefOf('2 não lidas por você')).toBe('/publicacoes?nao_lidas=true&escritorio_id=o1');
    });

    test('concorda com um só', async () => {
      comNumeros(1, 1);
      renderDash();

      expect(await screen.findByRole('link', { name: '1 publicação pendente' })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: '1 não lida por você' })).toBeInTheDocument();
    });

    test('com pendentes já abertas, diz que nenhuma está por ler', async () => {
      comNumeros(5, 0);
      renderDash();

      expect(await bloco()).toHaveTextContent('Nenhuma não lida por você.');
      expect(screen.queryByRole('link', { name: /por você/ })).not.toBeInTheDocument();
    });

    test('sem pendentes, diz isso', async () => {
      comNumeros(0, 0);
      renderDash();

      expect(await bloco()).toHaveTextContent('Nenhuma publicação pendente.');
      expect(within(await bloco()).queryByRole('link')).not.toBeInTheDocument();
    });

    test.each<[Partial<BuscaStatus>, string]>([
      [{ estado: 'atrasada', desde: '2026-12-27T08:06:00+00:00' }, 'Não foi possível buscar publicações desde 27/12. Confira no DJEN.'],
      [{ estado: 'sem_oab', atualizado_em: null }, 'nenhum advogado do escritório tem uma OAB válida'],
      [{ estado: 'desligada', atualizado_em: null }, 'A busca de publicações está desligada nesta instalação'],
      [{ visao: 'propria', estado: 'atrasada', desde: '2026-12-27T08:06:00+00:00' }, 'Não foi possível buscar suas publicações desde 27/12. Confira no DJEN.'],
      [{ visao: 'propria', estado: 'sem_oab', atualizado_em: null }, 'você não tem uma OAB válida cadastrada. Peça a um administrador'],
    ])('avisa quando a busca não traz publicações: %o', async (busca, texto) => {
      comNumeros(0, 0);
      comBusca(busca);
      renderDash();

      const alerta = await within(await bloco()).findByRole('alert');
      expect(alerta).toHaveTextContent(texto);
      expect(within(alerta).getByRole('link', { name: 'Confira no DJEN' })).toHaveAttribute('href', 'https://comunica.pje.jus.br/');
      expect(await bloco()).toHaveTextContent('Nenhuma publicação pendente.');
    });

    test('se o status da busca não carrega, avisa e mantém os números', async () => {
      respostaDaBusca = () => okJson({ detail: 'falhou' }, 500);
      renderDash();

      expect(await within(await bloco()).findByRole('alert')).toHaveTextContent('Não foi possível verificar');
      expect(screen.getByRole('link', { name: '5 publicações pendentes' })).toBeInTheDocument();
    });

    test.each(['em_dia', 'buscando'] as const)('com a busca %s não mostra o status', async (estado) => {
      comBusca({ estado });
      renderDash();
      await waitFor(() => expect(requestedPaths()).toContain('/publicacoes/busca'));
      await act(async () => {});

      expect(within(await bloco()).queryByRole('alert')).not.toBeInTheDocument();
      expect(await bloco()).not.toHaveTextContent(/Atualizado|Buscando/);
    });
  });

  describe('Processos parados', () => {
    const linhaDe = async (link: string) => (await screen.findByRole('link', { name: link })).closest('li')!;

    test('mostra o total e cada linha com número, partes, status, última movimentação e dias parado', async () => {
      renderDash();

      const bloco = (await screen.findByRole('heading', { level: 3, name: 'Processos parados' })).parentElement!;
      expect(bloco).toHaveTextContent('12 processos parados há 30 dias ou mais');
      const p1 = await linhaDe('0001234-64.2026.8.06.0001');
      expect(p1).toHaveTextContent('Maria da Silva × ALFA LTDA');
      expect(within(p1).getByText('Em Andamento')).toHaveAttribute('data-tone', 'warning');
      expect(p1).toHaveTextContent('Última movimentação: 14/08/2026');
      expect(p1).toHaveTextContent('há 130 dias');

      const p2 = await linhaDe('Sem número');
      expect(p2).toHaveTextContent('João Souza × BETA SA');
      expect(p2).toHaveTextContent('Nenhuma movimentação');
      expect(p2).toHaveTextContent('há 82 dias');
    });

    test('cada linha leva ao Processo', async () => {
      renderDash();

      expect(await hrefOf('0001234-64.2026.8.06.0001')).toBe('/processos/p1?escritorio_id=o1');
      expect(await hrefOf('Sem número')).toBe('/processos/p2?escritorio_id=o1');
    });

    test('sem processos parados mostra a mensagem', async () => {
      mockApi(() => Promise.resolve(okJson({ ...PAINEL, parados: SEM_PARADOS })));
      renderDash();

      expect(await screen.findByText('Nenhum processo parado há 30 dias ou mais.')).toBeInTheDocument();
    });

    test('"Registrar movimentação" abre o modal do Processo da linha e, ao salvar, recarrega o painel', async () => {
      mockApi(
        () => Promise.resolve(okJson(PAINEL)),
        () => Promise.resolve(okJson({ status: 'registrado' }, 201)),
        () => Promise.resolve(okJson({ ...PAINEL, parados: SEM_PARADOS })),
      );
      renderDash();
      const p2 = await linhaDe('Sem número');

      fireEvent.click(within(p2).getByRole('button', { name: 'Registrar movimentação' }));
      const dialog = await screen.findByRole('dialog', { name: 'Registrar movimento' });
      expect(within(dialog).getByLabelText('Status atual')).toHaveTextContent('Cadastrado');
      fireEvent.change(within(dialog).getByLabelText(/^Tipo/), { target: { value: 'Primeira petição' } });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar' }));

      expect(await screen.findByText('Nenhum processo parado há 30 dias ou mais.')).toBeInTheDocument();
      expect(requestedPaths()).toEqual(['/painel', '/publicacoes/busca', '/movimentos', '/painel']);
      const [, init] = vi.mocked(global.fetch).mock.calls[2];
      expect(JSON.parse(String(init?.body))).toMatchObject({ processo_id: 'p2', status_anterior: 'Cadastrado' });
    });

    test('assistente não vê o Tipo de arquivamento no modal', async () => {
      vi.mocked(useAuth).mockReturnValue({ user: { user_id: 'u2', nome: 'Bia', role: 'assistente' } } as any);
      mockApi(() => Promise.resolve(okJson({
        ...PAINEL,
        parados: { ...PAINEL.parados, processos: [{ ...PAINEL.parados.processos[0], status: 'Concluido' }] },
      })));
      renderDash();
      const p1 = await linhaDe('0001234-64.2026.8.06.0001');

      fireEvent.click(within(p1).getByRole('button', { name: 'Registrar movimentação' }));

      const dialog = await screen.findByRole('dialog', { name: 'Registrar movimento' });
      expect(within(dialog).getByText('Somente advogado ou admin pode arquivar o processo.')).toBeInTheDocument();
    });
  });

  describe('Últimas movimentações', () => {
    test('cada movimentação mostra data, Tipo, número CNJ e a mudança de status quando há', async () => {
      renderDash();

      const m1 = await screen.findByRole('link', { name: /Audiência/ });
      expect(m1).toHaveTextContent('20/12/2026');
      expect(m1).toHaveTextContent('0001234-64.2026.8.06.0001');
      expect(m1).toHaveTextContent('Cadastrado → Em Andamento');

      const m2 = screen.getByRole('link', { name: /Juntada/ });
      expect(m2).toHaveTextContent('05/12/2026');
      expect(m2).toHaveTextContent('Sem número');
      expect(m2).not.toHaveTextContent('→');
    });

    test('usa o rótulo do status (Concluído com acento)', async () => {
      mockApi(() => Promise.resolve(okJson({
        ...PAINEL,
        ultimas_movimentacoes: [{ ...ULTIMAS_MOVIMENTACOES[0], status_anterior: 'Em Andamento', status_novo: 'Concluido' }],
      })));
      renderDash();

      expect(await screen.findByRole('link', { name: /Audiência/ })).toHaveTextContent('Em Andamento → Concluído');
    });

    test('cada movimentação leva ao seu Processo e "Ver todas" às Movimentações', async () => {
      renderDash();

      expect(await hrefOf(/Audiência/)).toBe('/processos/p1?escritorio_id=o1');
      expect(await hrefOf(/Juntada/)).toBe('/processos/p2?escritorio_id=o1');
      expect(await hrefOf('Ver todas')).toBe('/movimentacoes?escritorio_id=o1');
    });

    test('sem movimentações diz que não há nenhuma', async () => {
      mockApi(() => Promise.resolve(okJson({ ...PAINEL, ultimas_movimentacoes: [] })));
      renderDash();

      expect(await screen.findByText('Nenhuma movimentação registrada.')).toBeInTheDocument();
    });
  });
});
