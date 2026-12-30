import React from 'react';
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { vi, beforeEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ProcessoDetalhe } from './ProcessoDetalhe';
import { ToastProvider } from '../../ui/Toast';
import { ConfirmProvider } from '../../ui/useConfirm';
import { pendentesKey } from '../publicacoes/pendentes';
import App from '../../App';
import { queryClient as appQueryClient } from '../../lib/queryClient';

vi.mock('../auth/useAuth', () => ({
  AuthProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useAuth: vi.fn(),
}));
import { useAuth as _useAuth } from '../auth/useAuth';
const mockUseAuth = vi.mocked(_useAuth);

const okJson = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });

const PROCESSO = {
  processo_id: 'p1', id: 'p1', id_cliente: 'c1', id_reclamado: 'r1',
  numero_processo: '0001234-64.2026.8.06.0001', data_autua: '2026-01-10',
  valor_causa: '15000.50', id_area: 'Civel', id_rito: 'Ordinario',
  status: 'Em Andamento', observacao: 'obs inicial',
};

const MOVS = [
  { movimento_id: 'm2', processo_id: 'p1', data_movimento: '2026-11-05', tipo: 'Audiência',
    descricao: 'Instrução', status_anterior: 'Em Andamento', status_novo: 'Concluido' },
  { movimento_id: 'm1', processo_id: 'p1', data_movimento: '2026-10-01', tipo: 'Petição',
    descricao: 'Moção inicial', status_anterior: 'Cadastrado', status_novo: 'Em Andamento' },
];

type Handler = (url: URL, init?: RequestInit) => Response | undefined;
let override: Handler | null = null;
let processo: Record<string, unknown>;
let movimentos: Record<string, unknown>[];

beforeEach(() => {
  override = null;
  processo = { ...PROCESSO };
  movimentos = [...MOVS];
  global.fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost');
    const method = init?.method ?? 'GET';
    const custom = override?.(url, init);
    if (custom) return Promise.resolve(custom);
    if (url.pathname === '/vinculos/me') {
      return Promise.resolve(okJson({ status: 'listado', vinculos: [{ vinculo_id: 'v1', user_id: 'u', escritorio_id: 'esc-1', role: 'advogado' }] }));
    }
    if (url.pathname.startsWith('/escritorios/')) {
      return Promise.resolve(okJson({ status: 'consultado', escritorio: { escritorio_id: 'esc-1', razao_social: 'X', nome_fantasia: 'Escritório Principal', cnpj: '' } }));
    }
    if (url.pathname === '/processos/p1' && method === 'GET') {
      return Promise.resolve(okJson({ status: 'consultado', processo }));
    }
    if (url.pathname === '/processos/p1' && method === 'PUT') {
      processo = { ...processo, ...JSON.parse(String(init?.body)) };
      return Promise.resolve(okJson({ status: 'atualizado', processo }));
    }
    if (url.pathname === '/processos/p1' && method === 'DELETE') {
      return Promise.resolve(okJson({ status: 'deletado', processo: { id: 'p1' } }));
    }
    if (url.pathname === '/publicacoes') {
      return Promise.resolve(okJson({ status: 'listado', publicacoes: [], total: 0 }));
    }
    if (url.pathname === '/movimentos' && method === 'GET') {
      return Promise.resolve(okJson({ status: 'listado', movimentos }));
    }
    if (url.pathname === '/movimentos' && method === 'POST') {
      const novo = { movimento_id: 'm3', ...JSON.parse(String(init?.body)) };
      movimentos = [...movimentos, novo];
      // Como o backend: status_novo aplica a transição no Processo.
      if (novo.status_novo) processo = { ...processo, status: novo.status_novo };
      return Promise.resolve(okJson({ status: 'criado', movimento: novo }, 201));
    }
    return Promise.resolve(okJson({ detail: 'processo nao encontrado' }, 404));
  }) as any;
});

const loginAs = (role: string) =>
  mockUseAuth.mockReturnValue({
    user: { user_id: 'u', nome: 'Test', role }, isAuthenticated: true, loading: false,
    login: async () => true, logout: async () => {},
  } as any);

const renderAs = (
  role: string,
  id = 'p1',
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
) => {
  loginAs(role);
  return render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <ConfirmProvider>
          <MemoryRouter initialEntries={[`/processos/${id}`]}>
            <Routes>
              <Route path="/processos/:id" element={<ProcessoDetalhe id={id} />} />
              <Route path="/processos" element={<p>Lista de processos</p>} />
              <Route path="/admin/usuarios" element={<p>Tela de usuários</p>} />
            </Routes>
          </MemoryRouter>
        </ConfirmProvider>
      </ToastProvider>
    </QueryClientProvider>,
  );
};

const notices = () => within(screen.getByRole('region', { name: /Notificações/ }));
const calls = (method: string, path: string) =>
  (global.fetch as any).mock.calls.filter((c: any[]) =>
    (c[1]?.method ?? 'GET') === method && new URL(String(c[0]), 'http://localhost').pathname === path);
const lastBody = (method: string, path: string) => {
  const list = calls(method, path);
  return JSON.parse(list[list.length - 1][1].body);
};
const loaded = () => screen.findByRole('heading', { name: '0001234-64.2026.8.06.0001' });

describe('ProcessoDetalhe — dados', () => {
  test('carrega o Processo pelo id e mostra Dados gerais', async () => {
    renderAs('advogado');
    await loaded();
    expect(calls('GET', '/processos/p1')).toHaveLength(1);
    expect(screen.getByRole('tab', { name: 'Dados gerais', selected: true })).toBeInTheDocument();
    expect(screen.getByTestId('area')).toHaveTextContent('Cível');
    expect(screen.getByTestId('rito')).toHaveTextContent('Ordinário');
    expect(screen.getByTestId('status')).toHaveTextContent('Em Andamento');
    expect(screen.getByTestId('valor_causa')).toHaveTextContent(/15\.000,50/);
    expect(screen.getByTestId('observacao')).toHaveTextContent('obs inicial');
  });

  test('Processo inexistente mostra aviso de erro', async () => {
    renderAs('advogado', 'nao-existe');
    expect(await screen.findByRole('alert')).toHaveTextContent('Processo não encontrado.');
  });

  test('aba Movimentações mostra a linha do tempo em ordem cronológica e só o painel ativo', async () => {
    renderAs('advogado');
    await loaded();
    expect(screen.queryByRole('list', { name: /linha do tempo/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Movimentações' }));
    const timeline = await screen.findByRole('list', { name: /linha do tempo/i });
    await waitFor(() => expect(within(timeline).getAllByRole('listitem')).toHaveLength(2));
    const items = within(timeline).getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('Petição');
    expect(items[1]).toHaveTextContent('Audiência');
    expect(screen.queryByTestId('area')).not.toBeInTheDocument();
  });

  test('na linha do tempo, as Movimentações do DJEN têm a marca e o link da Publicação', async () => {
    movimentos = [
      MOVS[1],
      { movimento_id: 'm3', processo_id: 'p1', data_movimento: '2026-12-01', tipo: 'Intimação',
        descricao: '1ª Vara · Despacho', status_novo: null, publicacao_id: 'pub1', publicacao_cancelada: false },
      { movimento_id: 'm4', processo_id: 'p1', data_movimento: '2026-12-02', tipo: 'Edital',
        descricao: null, status_novo: null, publicacao_id: 'pub2', publicacao_cancelada: true },
    ];
    renderAs('advogado');
    await loaded();
    fireEvent.click(screen.getByRole('tab', { name: 'Movimentações' }));
    const [digitada, normal, cancelada] = (await screen.findAllByRole('listitem')).map((li) => within(li));

    expect(digitada.queryByText('DJEN')).not.toBeInTheDocument();
    expect(digitada.queryByRole('link')).not.toBeInTheDocument();
    expect(normal.getByText('DJEN')).toBeInTheDocument();
    expect(normal.queryByText('Cancelada')).not.toBeInTheDocument();
    expect(normal.getByRole('link', { name: 'Ver publicação' })).toHaveAttribute('href', '/publicacoes/pub1');
    expect(cancelada.getByText('Cancelada')).toBeInTheDocument();
  });

  test('aba Publicações mostra as do Processo e o estado do histórico, também depois de preencher o número', async () => {
    processo = { ...processo, numero_processo: null, busca_historico: null };
    override = (url, init) => {
      if (url.pathname === '/publicacoes') return okJson({ status: 'listado', publicacoes: [], total: 0 });
      if (url.pathname === '/processos/p1' && init?.method === 'PUT') {
        processo = { ...processo, ...JSON.parse(String(init.body)), busca_historico: 'aguardando' };
        return okJson({ status: 'atualizado', processo });
      }
      return undefined;
    };
    renderAs('assistente');
    await screen.findByRole('heading', { name: 'Processo sem número' });
    fireEvent.click(screen.getByRole('tab', { name: 'Publicações' }));
    expect(await screen.findByText('Nenhuma publicação deste processo.')).toBeInTheDocument();
    expect(new URL(String(calls('GET', '/publicacoes')[0][0]), 'http://localhost').searchParams.get('processo_id')).toBe('p1');

    fireEvent.click(screen.getByRole('button', { name: 'Editar' }));
    const dialog = await screen.findByRole('dialog', { name: 'Editar processo' });
    fireEvent.change(within(dialog).getByLabelText(/^Número do processo/), { target: { value: '0009999-24.2026.8.06.0001' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText(/ainda não terminou de buscar as publicações anteriores/i)).toBeInTheDocument();
    expect(lastBody('PUT', '/processos/p1')).not.toHaveProperty('busca_historico');
  });

  test('assistente não vê valor_causa', async () => {
    renderAs('assistente');
    await loaded();
    expect(screen.queryByTestId('valor_causa')).not.toBeInTheDocument();
    expect(screen.queryByText(/15\.000/)).not.toBeInTheDocument();
  });
});

describe('ProcessoDetalhe — editar', () => {
  const openEdit = async () => {
    await loaded();
    fireEvent.click(screen.getByRole('button', { name: 'Editar' }));
    return screen.findByRole('dialog', { name: 'Editar processo' });
  };

  test('abre um Modal preenchido; salvar envia PUT, avisa e atualiza a página', async () => {
    renderAs('advogado');
    const dialog = await openEdit();
    expect(within(dialog).getByLabelText(/^Número do processo/)).toHaveValue('0001234-64.2026.8.06.0001');
    expect(within(dialog).getByLabelText(/^Valor da causa/)).toHaveValue('R$ 15.000,50');
    fireEvent.change(within(dialog).getByLabelText(/^Número do processo/), { target: { value: '0009999-24.2026.8.06.0001' } });
    fireEvent.change(within(dialog).getByLabelText(/^Valor da causa/), { target: { value: '200000' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(calls('PUT', '/processos/p1')).toHaveLength(1));
    expect(lastBody('PUT', '/processos/p1')).toEqual({
      id_cliente: 'c1', id_reclamado: 'r1', numero_processo: '0009999-24.2026.8.06.0001',
      data_autua: '2026-01-10', valor_causa: '2000.00', id_area: 'Civel', id_rito: 'Ordinario',
      status: 'Em Andamento', observacao: 'obs inicial',
    });
    expect(await notices().findByText('Processo atualizado.')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: '0009999-24.2026.8.06.0001' })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  test('após salvar, a lista paginada de Processos em cache fica desatualizada', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const listaKey = ['entity-list', '/processos', {}, 1];
    qc.setQueryData(listaKey, { processos: [], total: 0 });
    renderAs('advogado', 'p1', qc);
    const dialog = await openEdit();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar' }));

    expect(await notices().findByText('Processo atualizado.')).toBeInTheDocument();
    expect(qc.getQueryState(listaKey)?.isInvalidated).toBe(true);
  });

  test('número fora do padrão CNJ é recusado no formulário, sem PUT', async () => {
    renderAs('advogado');
    const dialog = await openEdit();
    fireEvent.change(within(dialog).getByLabelText(/^Número do processo/), { target: { value: '123' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar' }));
    expect(await within(dialog).findByText(/padrão CNJ/)).toBeInTheDocument();
    expect(calls('PUT', '/processos/p1')).toHaveLength(0);
  });

  test('erro da API ao salvar vira toast de erro e o Modal continua aberto', async () => {
    override = (url, init) => (url.pathname === '/processos/p1' && init?.method === 'PUT'
      ? okJson({ detail: 'numero_processo fora do padrao CNJ' }, 422) : undefined);
    renderAs('advogado');
    const dialog = await openEdit();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar' }));
    expect(await notices().findByText('numero_processo fora do padrao CNJ')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Editar processo' })).toBeInTheDocument();
  });

  test('assistente edita sem o campo valor_causa e o PUT mantém o valor atual', async () => {
    renderAs('assistente');
    const dialog = await openEdit();
    expect(within(dialog).queryByLabelText(/^Valor da causa/)).not.toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText(/^Observação/), { target: { value: 'nova obs' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(calls('PUT', '/processos/p1')).toHaveLength(1));
    const body = lastBody('PUT', '/processos/p1');
    expect(body.valor_causa).toBe('15000.50');
    expect(body.observacao).toBe('nova obs');
  });
});

describe('ProcessoDetalhe — trocar o número remove as Publicações do antigo', () => {
  const OUTRO = '0009999-24.2026.8.06.0001';
  /** O Processo tem `total` Publicações; `null` = a contagem falha. */
  const comPublicacoes = (total: number | null) => {
    override = (url) => (url.pathname === '/publicacoes'
      ? (total === null ? okJson({ detail: 'erro' }, 500) : okJson({ status: 'listado', publicacoes: [], total }))
      : undefined);
  };
  const salvarCom = async (campo: RegExp, valor: string) => {
    await loaded();
    fireEvent.click(screen.getByRole('button', { name: 'Editar' }));
    const dialog = await screen.findByRole('dialog', { name: 'Editar processo' });
    fireEvent.change(within(dialog).getByLabelText(campo), { target: { value: valor } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar' }));
    return dialog;
  };
  const NUMERO_CNJ = /^Número do processo/;

  test.each([
    [12, OUTRO, '12 publicações do número antigo serão removidas, com suas movimentações.'],
    [1, '', '1 publicação do número antigo será removida, com suas movimentações.'],
  ])('com %i Publicações, trocar por "%s" pede confirmação e só então salva', async (total, numero, texto) => {
    comPublicacoes(total);
    renderAs('assistente');
    await salvarCom(NUMERO_CNJ, numero);

    const confirmacao = await screen.findByRole('alertdialog');
    expect(within(confirmacao).getByText(texto)).toBeInTheDocument();
    expect(calls('PUT', '/processos/p1')).toHaveLength(0);
    const { searchParams } = new URL(String(calls('GET', '/publicacoes')[0][0]), 'http://localhost');
    expect(Object.fromEntries(searchParams)).toMatchObject({ processo_id: 'p1', situacao: 'todas', limit: '0' });

    fireEvent.click(within(confirmacao).getByRole('button', { name: 'Trocar e remover' }));
    expect(await notices().findByText('Processo atualizado.')).toBeInTheDocument();
    expect(calls('PUT', '/processos/p1')).toHaveLength(1);
    expect(lastBody('PUT', '/processos/p1').numero_processo).toBe(numero || null);
  });

  test.each([
    ['Cancelar', (c: HTMLElement) => fireEvent.click(within(c).getByRole('button', { name: 'Cancelar' }))],
    ['Escape', (c: HTMLElement) => fireEvent.keyDown(c, { key: 'Escape' })],
  ])('%s não salva nada e volta ao formulário como estava', async (_nome, desistir) => {
    comPublicacoes(3);
    renderAs('advogado');
    await salvarCom(NUMERO_CNJ, OUTRO);
    desistir(await screen.findByRole('alertdialog'));

    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    const dialog = screen.getByRole('dialog', { name: 'Editar processo' });
    expect(within(dialog).getByLabelText(NUMERO_CNJ)).toHaveValue(OUTRO);
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Salvar' })).toBeEnabled());
    expect(calls('PUT', '/processos/p1')).toHaveLength(0);
  });

  test('sem Publicações salva direto', async () => {
    comPublicacoes(0);
    renderAs('advogado');
    await salvarCom(NUMERO_CNJ, OUTRO);
    expect(await notices().findByText('Processo atualizado.')).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  test('se não dá para contar, avisa e não salva', async () => {
    comPublicacoes(null);
    renderAs('advogado');
    await salvarCom(NUMERO_CNJ, OUTRO);
    expect(await notices().findByText(/Não foi possível conferir as publicações do número antigo/)).toBeInTheDocument();
    expect(calls('PUT', '/processos/p1')).toHaveLength(0);
    expect(screen.getByRole('dialog', { name: 'Editar processo' })).toBeInTheDocument();
  });

  test('número só reformatado, ou outro campo, não conta nem pergunta', async () => {
    comPublicacoes(3);
    processo = { ...processo, numero_processo: '00012346420268060001' };
    renderAs('advogado');
    await screen.findByRole('heading', { name: '00012346420268060001' });
    fireEvent.click(screen.getByRole('button', { name: 'Editar' }));
    const dialog = await screen.findByRole('dialog', { name: 'Editar processo' });
    fireEvent.change(within(dialog).getByLabelText(NUMERO_CNJ), { target: { value: PROCESSO.numero_processo } });
    fireEvent.change(within(dialog).getByLabelText(/^Observação/), { target: { value: 'nova obs' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar' }));

    expect(await notices().findByText('Processo atualizado.')).toBeInTheDocument();
    expect(calls('GET', '/publicacoes')).toHaveLength(0);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  test.each(['trocar o número', 'excluir'])('%s atualiza as telas que mostravam as Publicações', async (acao) => {
    comPublicacoes(3);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const chaves = [
      ['entity-list', '/publicacoes', {}, 1], pendentesKey, ['painel', 'esc-1'],
      ['movimentos', { processo_id: 'p1' }], ['entity-list', '/movimentos', {}, 1],
    ];
    chaves.forEach((chave) => qc.setQueryData(chave, {}));
    qc.setQueryData(['publicacao', 'pub1'], {});
    renderAs('advogado', 'p1', qc);
    if (acao === 'excluir') {
      await loaded();
      fireEvent.click(screen.getByRole('button', { name: 'Excluir processo' }));
      fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Excluir' }));
      expect(await screen.findByText('Lista de processos')).toBeInTheDocument();
    } else {
      await salvarCom(NUMERO_CNJ, OUTRO);
      fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Trocar e remover' }));
      expect(await notices().findByText('Processo atualizado.')).toBeInTheDocument();
    }
    expect(chaves.filter((chave) => !qc.getQueryState(chave)?.isInvalidated)).toEqual([]);
    // O teor removido não fica guardado no navegador.
    expect(qc.getQueryData(['publicacao', 'pub1'])).toBeUndefined();
  });
});

describe('ProcessoDetalhe — status e exclusão (ADR-0007)', () => {
  test('arquivar envia PUT com status Arquivado e avisa', async () => {
    renderAs('advogado');
    await loaded();
    fireEvent.click(screen.getByRole('button', { name: /arquivar/i }));
    await waitFor(() => expect(calls('PUT', '/processos/p1')).toHaveLength(1));
    expect(lastBody('PUT', '/processos/p1').status).toBe('Arquivado');
    expect(await notices().findByText('Processo arquivado.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('Arquivado'));
  });

  test('erro 409 ao arquivar vira toast de erro', async () => {
    override = (url, init) => (url.pathname === '/processos/p1' && init?.method === 'PUT'
      ? okJson({ detail: 'transicao invalida' }, 409) : undefined);
    renderAs('advogado');
    await loaded();
    fireEvent.click(screen.getByRole('button', { name: /arquivar/i }));
    expect(await notices().findByText('transicao invalida')).toBeInTheDocument();
  });

  test('assistente edita, mas não vê excluir nem arquivar', async () => {
    renderAs('assistente');
    await loaded();
    expect(screen.getByRole('button', { name: 'Editar' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /excluir/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /arquivar/i })).not.toBeInTheDocument();
  });

  test('excluir pede confirmação; Cancelar não exclui', async () => {
    renderAs('advogado');
    await loaded();
    fireEvent.click(screen.getByRole('button', { name: 'Excluir processo' }));
    const confirmacao = await screen.findByRole('alertdialog', { name: /excluir processo/i });
    expect(confirmacao).toHaveTextContent(
      'O processo, suas publicações e todas as suas movimentações serão excluídos. Esta ação não pode ser desfeita.',
    );
    fireEvent.click(within(confirmacao).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(calls('DELETE', '/processos/p1')).toHaveLength(0);
  });

  test('excluir confirmado envia DELETE e volta para a lista', async () => {
    renderAs('admin');
    await loaded();
    fireEvent.click(screen.getByRole('button', { name: 'Excluir processo' }));
    const confirmacao = await screen.findByRole('alertdialog', { name: /excluir processo/i });
    fireEvent.click(within(confirmacao).getByRole('button', { name: 'Excluir' }));
    expect(await screen.findByText('Lista de processos')).toBeInTheDocument();
    expect(calls('DELETE', '/processos/p1')).toHaveLength(1);
    expect(await notices().findByText('Processo excluído.')).toBeInTheDocument();
  });

  test('admin navega para Gerenciar usuários sem recarregar a página', async () => {
    renderAs('admin');
    await loaded();
    fireEvent.click(screen.getByRole('link', { name: 'Gerenciar usuários' }));
    expect(await screen.findByText('Tela de usuários')).toBeInTheDocument();
  });

  test('advogado não vê Gerenciar usuários', async () => {
    renderAs('advogado');
    await loaded();
    expect(screen.queryByRole('link', { name: 'Gerenciar usuários' })).not.toBeInTheDocument();
  });
});

const abrirRegistrar = async (role: string, status?: string) => {
  if (status) processo = { ...processo, status };
  renderAs(role);
  await loaded();
  fireEvent.click(screen.getByRole('tab', { name: 'Movimentações' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Registrar movimento' }));
  return screen.findByRole('dialog', { name: 'Registrar movimento' });
};
const opcoesTipo = (dialog: HTMLElement) =>
  within(within(dialog).getByLabelText(/^Tipo/)).getAllByRole('option').map((o) => o.textContent);

describe('ProcessoDetalhe — Tipo guiado pelo Status do Processo', () => {
  test('Cadastrado: mostra Status atual, oferece só Primeira petição / Ação judicial e move para Em Andamento', async () => {
    const dialog = await abrirRegistrar('advogado', 'Cadastrado');
    expect(within(dialog).getByLabelText('Status atual')).toHaveTextContent('Cadastrado');
    expect(within(dialog).queryByRole('textbox', { name: 'Status atual' })).not.toBeInTheDocument();
    expect(opcoesTipo(dialog)).toEqual(['Selecione o tipo', 'Primeira petição', 'Ação judicial']);
    fireEvent.change(within(dialog).getByLabelText(/^Tipo/), { target: { value: 'Primeira petição' } });
    expect(within(dialog).getByText('O processo passará para: Em Andamento')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(calls('POST', '/movimentos')).toHaveLength(1));
    expect(lastBody('POST', '/movimentos')).toMatchObject({
      tipo: 'Primeira petição', status_anterior: 'Cadastrado', status_novo: 'Em Andamento',
    });
    expect(await notices().findByText('Movimento registrado.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Dados gerais' }));
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('Em Andamento'));
  });

  test('Em Andamento: oferece as seis Movimentações; Sentença leva a Concluído', async () => {
    const dialog = await abrirRegistrar('advogado', 'Em Andamento');
    expect(within(dialog).getByLabelText('Status atual')).toHaveTextContent('Em Andamento');
    expect(within(dialog).queryByRole('textbox', { name: 'Status atual' })).not.toBeInTheDocument();
    expect(opcoesTipo(dialog)).toEqual([
      'Selecione o tipo', 'Petição', 'Despacho', 'Audiência', 'Sentença', 'Acordo', 'Trânsito em julgado',
    ]);
    fireEvent.change(within(dialog).getByLabelText(/^Tipo/), { target: { value: 'Sentença' } });
    expect(within(dialog).getByText('O processo passará para: Concluído')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(calls('POST', '/movimentos')).toHaveLength(1));
    expect(lastBody('POST', '/movimentos')).toMatchObject({
      tipo: 'Sentença', status_anterior: 'Em Andamento', status_novo: 'Concluido',
    });
  });

  test('Em Andamento: Despacho mantém o Processo Em Andamento', async () => {
    const dialog = await abrirRegistrar('advogado', 'Em Andamento');
    fireEvent.change(within(dialog).getByLabelText(/^Tipo/), { target: { value: 'Despacho' } });
    expect(within(dialog).getByText('O processo continuará: Em Andamento')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(calls('POST', '/movimentos')).toHaveLength(1));
    expect(lastBody('POST', '/movimentos')).toMatchObject({
      tipo: 'Despacho', status_anterior: 'Em Andamento', status_novo: 'Em Andamento',
    });
  });

  test('Concluído como advogado: só Arquivamento administrativo, que leva a Arquivado', async () => {
    const dialog = await abrirRegistrar('advogado', 'Concluido');
    expect(within(dialog).getByLabelText('Status atual')).toHaveTextContent('Concluído');
    expect(within(dialog).queryByRole('textbox', { name: 'Status atual' })).not.toBeInTheDocument();
    expect(opcoesTipo(dialog)).toEqual(['Selecione o tipo', 'Arquivamento administrativo']);
    fireEvent.change(within(dialog).getByLabelText(/^Tipo/), { target: { value: 'Arquivamento administrativo' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(calls('POST', '/movimentos')).toHaveLength(1));
    expect(lastBody('POST', '/movimentos')).toMatchObject({
      tipo: 'Arquivamento administrativo', status_anterior: 'Concluido', status_novo: 'Arquivado',
    });
  });

  test('Concluído como assistente: sem Tipo, explica o motivo e não deixa salvar', async () => {
    const dialog = await abrirRegistrar('assistente', 'Concluido');
    expect(within(dialog).getByLabelText('Status atual')).toHaveTextContent('Concluído');
    expect(within(dialog).queryByRole('textbox', { name: 'Status atual' })).not.toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/^Tipo/)).not.toBeInTheDocument();
    expect(within(dialog).getByText('Somente advogado ou admin pode arquivar o processo.')).toBeInTheDocument();
    const salvar = within(dialog).getByRole('button', { name: 'Salvar' });
    expect(salvar).toBeDisabled();
    fireEvent.click(salvar);
    expect(calls('POST', '/movimentos')).toHaveLength(0);
  });

  test('Arquivado: sem Tipo, explica que não aceita movimentos e não deixa salvar', async () => {
    const dialog = await abrirRegistrar('advogado', 'Arquivado');
    expect(within(dialog).getByLabelText('Status atual')).toHaveTextContent('Arquivado');
    expect(within(dialog).queryByRole('textbox', { name: 'Status atual' })).not.toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/^Tipo/)).not.toBeInTheDocument();
    expect(within(dialog).getByText('Processo arquivado não aceita novos movimentos.')).toBeInTheDocument();
    const salvar = within(dialog).getByRole('button', { name: 'Salvar' });
    expect(salvar).toBeDisabled();
    fireEvent.click(salvar);
    expect(calls('POST', '/movimentos')).toHaveLength(0);
  });

  test('Status desconhecido: sem Tipo, aviso genérico (não o de arquivado) e não deixa salvar', async () => {
    const dialog = await abrirRegistrar('advogado', 'Suspenso');
    expect(within(dialog).queryByLabelText(/^Tipo/)).not.toBeInTheDocument();
    expect(within(dialog).getByText('Não há movimentos disponíveis para o status atual.')).toBeInTheDocument();
    expect(within(dialog).queryByText('Processo arquivado não aceita novos movimentos.')).not.toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Salvar' })).toBeDisabled();
  });
  test('Status muda por refetch com o Modal aberto: Salvar envia o Status visto ao abrir (US17)', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    processo = { ...processo, status: 'Em Andamento' };
    renderAs('advogado', 'p1', qc);
    await loaded();
    fireEvent.click(screen.getByRole('tab', { name: 'Movimentações' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Registrar movimento' }));
    const dialog = await screen.findByRole('dialog', { name: 'Registrar movimento' });
    fireEvent.change(within(dialog).getByLabelText(/^Tipo/), { target: { value: 'Sentença' } });
    // O refetch traz o Processo já Concluído; o notifyManager do TanStack entrega no próximo tick.
    await act(async () => {
      qc.setQueryData(['processo', 'p1'], { ...processo, status: 'Concluido' });
      await new Promise((r) => setTimeout(r, 0));
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(calls('POST', '/movimentos')).toHaveLength(1));
    expect(lastBody('POST', '/movimentos')).toMatchObject({
      tipo: 'Sentença', status_anterior: 'Em Andamento', status_novo: 'Concluido',
    });
  });
});

describe('ProcessoDetalhe — registrar Movimentação', () => {
  test('Modal envia POST /movimentos e a linha do tempo mostra o novo movimento', async () => {
    renderAs('assistente');
    await loaded();
    fireEvent.click(screen.getByRole('tab', { name: 'Movimentações' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Registrar movimento' }));
    const dialog = await screen.findByRole('dialog', { name: 'Registrar movimento' });
    fireEvent.change(within(dialog).getByLabelText(/^Data/), { target: { value: '2026-12-01' } });
    fireEvent.change(within(dialog).getByLabelText(/^Tipo/), { target: { value: 'Despacho' } });
    fireEvent.change(within(dialog).getByLabelText(/^Descrição/), { target: { value: 'Envio de docs' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(calls('POST', '/movimentos')).toHaveLength(1));
    expect(lastBody('POST', '/movimentos')).toEqual({
      processo_id: 'p1', data_movimento: '2026-12-01', tipo: 'Despacho', descricao: 'Envio de docs',
      status_anterior: 'Em Andamento', status_novo: 'Em Andamento',
    });
    expect(await notices().findByText('Movimento registrado.')).toBeInTheDocument();
    const timeline = screen.getByRole('list', { name: /linha do tempo/i });
    expect(await within(timeline).findByText('Despacho')).toBeInTheDocument();
  });

  test('após registrar, a lista de Movimentações em cache fica desatualizada e é recarregada', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const listaKey = ['entity-list', '/movimentos', {}, 1];
    qc.setQueryData(listaKey, { movimentos: MOVS, total: 2 });
    renderAs('advogado', 'p1', qc);
    await loaded();
    fireEvent.click(screen.getByRole('tab', { name: 'Movimentações' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Registrar movimento' }));
    const dialog = await screen.findByRole('dialog', { name: 'Registrar movimento' });
    fireEvent.change(within(dialog).getByLabelText(/^Tipo/), { target: { value: 'Despacho' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar' }));

    expect(await notices().findByText('Movimento registrado.')).toBeInTheDocument();
    expect(qc.getQueryState(listaKey)?.isInvalidated).toBe(true);
  });

  test('Tipo é obrigatório', async () => {
    renderAs('advogado');
    await loaded();
    fireEvent.click(screen.getByRole('tab', { name: 'Movimentações' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Registrar movimento' }));
    const dialog = await screen.findByRole('dialog', { name: 'Registrar movimento' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar' }));
    expect(await within(dialog).findByText('Tipo: campo obrigatório.')).toBeInTheDocument();
    expect(calls('POST', '/movimentos')).toHaveLength(0);
  });

  test('erro 409 da API vira toast com a mensagem e o Modal continua aberto', async () => {
    override = (url, init) => (url.pathname === '/movimentos' && init?.method === 'POST'
      ? okJson({ detail: 'transicao invalida: Concluido -> Concluido' }, 409) : undefined);
    const dialog = await abrirRegistrar('advogado', 'Em Andamento');
    fireEvent.change(within(dialog).getByLabelText(/^Tipo/), { target: { value: 'Acordo' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar' }));
    expect(await notices().findByText('transicao invalida: Concluido -> Concluido')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Registrar movimento' })).toBeInTheDocument();
  });
});

describe('ProcessoDetalhe — pela URL', () => {
  test('abrir /processos/p1 no app carrega o Processo a partir do id da rota', async () => {
    appQueryClient.clear();
    loginAs('advogado');
    render(
      <MemoryRouter initialEntries={['/processos/p1']}>
        <App />
      </MemoryRouter>,
    );
    expect(await screen.findByRole('heading', { name: '0001234-64.2026.8.06.0001' })).toBeInTheDocument();
    expect(screen.getByTestId('status')).toHaveTextContent('Em Andamento');
  });
});
