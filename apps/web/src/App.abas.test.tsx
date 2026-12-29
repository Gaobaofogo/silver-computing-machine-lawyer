/**
 * Processos (Processos + Movimentações) e Partes (Clientes + Reclamados) como
 * páginas com abas (spec unificar-paginas). Usa o App inteiro num endereço, com
 * os providers reais; só o fetch é falso.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation, useNavigate, type NavigateFunction } from 'react-router-dom';
import React from 'react';
import App from './App';
import { queryClient } from './lib/queryClient';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

let papel: string;
/** `GET` das listas, na ordem: caminho e parâmetros, sem o Escritório. */
let pedidos: Array<{ path: string; params: Record<string, string> }>;

const LISTAS: Record<string, unknown> = {
  '/processos': { processos: [{ processo_id: 'p1', numero_processo: 'Processo 1', nome_cliente: 'Ana', status: 'Ativo' }] },
  '/movimentos': { movimentos: [{ movimento_id: 'm1', processo_id: 'p1', tipo: 'Sentença', data_movimento: '2026-11-20' }] },
  '/clientes': { clientes: [{ cliente_id: 'c1', nome_completo: 'Ana Cliente', cpf: '***', estado_civil: 'Solteiro', status: 'Ativo' }] },
  '/reclamados': { reclamados: [{ reclamado_id: 'r1', tipo: 'pf', nome: 'Rui Reclamado', cpf: '***' }] },
};

beforeEach(() => {
  papel = 'advogado';
  pedidos = [];
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const { pathname: path, searchParams } = new URL(String(input), 'http://x');
    if (path === '/me') return json(200, { sub: 'ana', nome: 'Ana', role: papel });
    if (path === '/vinculos/me') {
      return json(200, { status: 'listado', vinculos: ['esc-a', 'esc-b'].map((id, i) => (
        { vinculo_id: `v${i}`, user_id: 'ana', escritorio_id: id, role: 'advogado', created_at: `202${i}-01-01` })) });
    }
    if (path.startsWith('/escritorios/')) {
      const id = path.split('/')[2];
      return json(200, { status: 'ok', escritorio: { escritorio_id: id, nome_fantasia: id, razao_social: id, cnpj: '' } });
    }
    if (LISTAS[path]) {
      const { escritorio_id: _escritorio, ...params } = Object.fromEntries(searchParams);
      // `offset` distingue a tabela das buscas dos filtros de Processos.
      if ('offset' in params) pedidos.push({ path, params });
      return json(200, { status: 'ok', total: 45, ...(LISTAS[path] as object) }); // três páginas
    }
    return json(404, { detail: 'não encontrado' });
  }));
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); queryClient.clear(); });

let endereco: { path: string; params: Record<string, string> };
let navegar: NavigateFunction;
const Sonda: React.FC = () => {
  const { pathname, search } = useLocation();
  const { escritorio_id: _escritorio, ...params } = Object.fromEntries(new URLSearchParams(search));
  endereco = { path: pathname, params };
  navegar = useNavigate();
  return null;
};

/** Abre o App no histórico dado (o último endereço é o atual). */
const abrir = (...historico: string[]) =>
  render(<MemoryRouter initialEntries={historico}><App /><Sonda /></MemoryRouter>);
const sidebar = async () => within((await screen.findByRole('link', { name: 'Dashboard' })).closest('nav') as HTMLElement);
const voltar = () => act(() => navegar(-1));

describe('sidebar', () => {
  const itens = async () => (await sidebar()).getAllByRole('link').map((l) => l.textContent);

  test('quem não é admin vê Dashboard, Publicações, Processos e Partes', async () => {
    abrir('/dashboard');
    expect(await itens()).toEqual(['Dashboard', 'Publicações', 'Processos', 'Partes']);
  });

  test('o admin vê também os itens de administração', async () => {
    papel = 'admin';
    abrir('/dashboard');
    expect((await itens()).slice(0, 7)).toEqual(['Dashboard', 'Publicações', 'Processos', 'Partes', 'Escritórios', 'Auditoria', 'Usuários']);
  });

  test.each([
    ['/publicacoes', 'Publicações'],
    ['/publicacoes/pub1', 'Publicações'],
    ['/processos', 'Processos'],
    ['/movimentacoes', 'Processos'],
    ['/processos/p1', 'Processos'],
    ['/clientes', 'Partes'],
    ['/reclamados', 'Partes'],
    ['/clientes/c1', 'Partes'],
    ['/reclamados/r1', 'Partes'],
  ])('em %s o item ativo é %s', async (caminho, item) => {
    abrir(caminho);
    const links = (await sidebar()).getAllByRole('link');
    const ativos = links.filter((l) => l.getAttribute('aria-current') === 'page');
    expect(ativos.map((l) => l.textContent)).toEqual([item]);
    expect(links.filter((l) => l.classList.contains('bg-primary/5'))).toEqual(ativos);
  });

  test('Partes abre Clientes', async () => {
    abrir('/dashboard');
    fireEvent.click((await sidebar()).getByRole('link', { name: 'Partes' }));
    expect(await screen.findByRole('cell', { name: 'Ana Cliente' })).toBeInTheDocument();
    expect(endereco.path).toBe('/clientes');
  });
});

/** Primeira célula da lista de cada aba. */
const LINHA: Record<string, string> = {
  Processos: 'Processo 1', Movimentações: 'Sentença', Clientes: 'Ana Cliente', Reclamados: 'Rui Reclamado',
};
const aba = (nome: string) => screen.findByRole('tab', { name: nome });
/** Espera a aba estar selecionada com a lista dela carregada. */
const naAba = async (nome: string) => {
  expect(await screen.findByRole('cell', { name: LINHA[nome] })).toBeInTheDocument();
  expect(screen.getAllByRole('tab', { selected: true }).map((t) => t.textContent)).toEqual([nome]);
  expect(screen.getByRole('tabpanel', { name: nome })).toBeInTheDocument();
};
/** Clica na aba com os eventos que o navegador dispara (Radix ouve o mousedown e o foco). */
const irPara = async (nome: string) => {
  const alvo = await aba(nome);
  fireEvent.mouseDown(alvo, { button: 0 });
  act(() => alvo.focus());
  fireEvent.mouseUp(alvo, { button: 0 });
  fireEvent.click(alvo);
  await naAba(nome);
};
const ultimoPedido = (path: string) => pedidos.filter((p) => p.path === path).slice(-1)[0]?.params;
const campo = (nome: string) => within(screen.getByRole('form', { name: 'Filtros' })).getByLabelText(nome);

describe('abas', () => {
  test.each([
    ['/processos', 'Processos', ['Processos', 'Movimentações'], 'Processos'],
    ['/movimentacoes', 'Processos', ['Processos', 'Movimentações'], 'Movimentações'],
    ['/clientes', 'Partes', ['Clientes', 'Reclamados'], 'Clientes'],
    ['/reclamados', 'Partes', ['Clientes', 'Reclamados'], 'Reclamados'],
  ])('%s abre a página %s com a sua aba selecionada e um só título', async (caminho, titulo, abas, ativa) => {
    abrir(caminho);
    await naAba(ativa);
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual([titulo]);
    expect(within(screen.getByRole('tablist', { name: titulo })).getAllByRole('tab').map((t) => t.textContent)).toEqual(abas);
    expect(endereco).toEqual({ path: caminho, params: {} });
  });

  test('o espaçamento é o mesmo nas quatro abas', async () => {
    const classes = new Set<string>();
    for (const [caminho, nome] of [['/processos', 'Processos'], ['/movimentacoes', 'Movimentações'], ['/clientes', 'Clientes'], ['/reclamados', 'Reclamados']]) {
      const { unmount } = abrir(caminho);
      await naAba(nome);
      const painel = screen.getByRole('tabpanel');
      const pagina = screen.getByRole('heading', { level: 1 }).parentElement as HTMLElement;
      classes.add([pagina, painel, painel.firstElementChild as Element].map((e) => e.className).join(' | '));
      unmount();
    }
    expect([...classes]).toHaveLength(1);
  });

  test('os detalhes não mostram as abas das listas', async () => {
    abrir('/clientes/c1');
    await sidebar();
    expect(screen.queryByRole('tab', { name: 'Reclamados' })).not.toBeInTheDocument();
  });

  test.each([
    ['/movimentacoes?tipo=Sentença', 'Movimentações', 'Tipo', { tipo: 'Sentença' }, '/movimentos'],
    ['/reclamados?cpf=123', 'Reclamados', 'CPF', { cpf: '123' }, '/reclamados'],
  ])('%s abre a aba com o filtro no campo e no pedido', async (link, nome, rotulo, filtro, api) => {
    abrir(link);
    await naAba(nome);
    expect(campo(rotulo)).toHaveValue(Object.values(filtro)[0]);
    expect(pedidos.map((p) => p.path)).toEqual([api]);
    expect(ultimoPedido(api)).toEqual({ ...filtro, limit: '20', offset: '0' });
    expect(endereco.params).toEqual(filtro);
  });

  test('um Voltar desfaz uma troca de aba', async () => {
    abrir('/dashboard', '/clientes');
    await naAba('Clientes');
    await irPara('Reclamados');
    expect(endereco.path).toBe('/reclamados');
    await irPara('Clientes');
    voltar();
    await naAba('Reclamados');
    voltar();
    await naAba('Clientes');
    voltar();
    expect(endereco.path).toBe('/dashboard');
  });

  test('setas, Home e End trocam de aba e mantêm o foco nela', async () => {
    abrir('/processos');
    await naAba('Processos');
    act(() => screen.getByRole('tab', { name: 'Processos' }).focus());
    for (const [key, nome] of [['ArrowRight', 'Movimentações'], ['ArrowLeft', 'Processos'], ['End', 'Movimentações'], ['Home', 'Processos']]) {
      fireEvent.keyDown(document.activeElement as Element, { key });
      await waitFor(() => expect(screen.getByRole('tab', { name: nome })).toHaveFocus());
      await naAba(nome);
    }
    voltar();
    await naAba('Movimentações');
  });

  test('um erro numa lista fica no painel: as abas continuam e a outra lista abre', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {}); // o React registra o erro capturado
    const { clientes } = LISTAS['/clientes'] as { clientes: unknown[] };
    const [linha] = clientes.splice(0, 1, null);
    try {
      abrir('/clientes');
      expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível exibir esta tela.');
      await irPara('Reclamados');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    } finally {
      clientes.splice(0, 1, linha);
    }
  });
});

describe('filtros lembrados', () => {
  const digitar = (rotulo: string, valor: string) => {
    fireEvent.change(campo(rotulo), { target: { value: valor } });
    fireEvent.keyDown(campo(rotulo), { key: 'Enter' }); // aplica sem esperar a pausa
  };
  const irParaPagina2 = async (path: string) => {
    fireEvent.click(screen.getByRole('button', { name: 'Próxima página' }));
    await waitFor(() => expect(ultimoPedido(path)).toMatchObject({ offset: '20' }));
  };
  const trocarEscritorio = (id: string) =>
    fireEvent.change(screen.getByRole('combobox', { name: 'Selecionar escritório' }), { target: { value: id } });

  test('cada aba volta com os seus filtros e página, sem passá-los para a outra', async () => {
    abrir('/clientes');
    await naAba('Clientes');
    digitar('CPF', '123');
    fireEvent.change(campo('Status'), { target: { value: 'Ativo' } });
    await waitFor(() => expect(endereco.params).toEqual({ cpf: '123', status: 'Ativo' }));
    await irParaPagina2('/clientes');
    const antes = { endereco, pedido: ultimoPedido('/clientes') };
    expect(antes.pedido).toEqual({ cpf: '123', status: 'Ativo', limit: '20', offset: '20' });

    await irPara('Reclamados');
    expect(endereco).toEqual({ path: '/reclamados', params: {} });
    expect(campo('CPF')).toHaveValue('');
    expect(ultimoPedido('/reclamados')).toEqual({ limit: '20', offset: '0' });
    digitar('CPF', '999');
    await waitFor(() => expect(ultimoPedido('/reclamados')).toMatchObject({ cpf: '999' }));

    pedidos = [];
    await irPara('Clientes');
    await waitFor(() => expect(ultimoPedido('/clientes')).toEqual(antes.pedido));
    expect(pedidos.map((p) => p.path)).toEqual(['/clientes']);
    expect(endereco).toEqual(antes.endereco);
    expect(campo('CPF')).toHaveValue('123');
    expect(campo('Status')).toHaveValue('Ativo');
    expect(screen.getByText(/Página 2 de 3/)).toBeInTheDocument();

    await irPara('Reclamados');
    expect(campo('CPF')).toHaveValue('999');
  });

  test('vale também para Processos e Movimentações, e para uma aba deixada com o Voltar', async () => {
    abrir('/processos');
    await naAba('Processos');
    await irPara('Movimentações');
    digitar('Tipo', 'Sentença');
    await waitFor(() => expect(endereco.params).toEqual({ tipo: 'Sentença' }));
    voltar();
    await naAba('Processos');
    expect(endereco).toEqual({ path: '/processos', params: {} });
    await irPara('Movimentações');
    expect(endereco).toEqual({ path: '/movimentacoes', params: { tipo: 'Sentença' } });
    expect(campo('Tipo')).toHaveValue('Sentença');
  });

  test('o endereço vence: Voltar e links mostram só o que dizem', async () => {
    abrir('/reclamados?cpf=1');
    await naAba('Reclamados');
    await irPara('Clientes');
    act(() => navegar('/reclamados?cpf=2'));
    await naAba('Reclamados');
    expect(campo('CPF')).toHaveValue('2');
    voltar();
    await naAba('Clientes');
    voltar();
    await naAba('Reclamados');
    expect(campo('CPF')).toHaveValue('1');
  });

  test('o diálogo aberto não é lembrado', async () => {
    abrir('/clientes?cpf=123&novo=1');
    expect(await screen.findByRole('dialog', { name: 'Novo Cliente' })).toBeInTheDocument();
    act(() => navegar('/reclamados'));
    await naAba('Reclamados');
    await irPara('Clientes');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(endereco.params).toEqual({ cpf: '123' });
  });

  test.each([
    ['outra página com abas', 'Processos', 'Processos'],
    ['o Dashboard', 'Dashboard', null],
  ])('sair para %s esquece os filtros das duas abas', async (_onde, link, abaAberta) => {
    abrir('/reclamados?cpf=9');
    await naAba('Reclamados');
    await irPara('Clientes');
    digitar('CPF', '123');
    await waitFor(() => expect(endereco.params).toEqual({ cpf: '123' }));
    fireEvent.click((await sidebar()).getByRole('link', { name: link }));
    if (abaAberta) await naAba(abaAberta);

    fireEvent.click((await sidebar()).getByRole('link', { name: 'Partes' }));
    await naAba('Clientes');
    expect(endereco).toEqual({ path: '/clientes', params: {} });
    expect(campo('CPF')).toHaveValue('');
    await irPara('Reclamados');
    expect(endereco).toEqual({ path: '/reclamados', params: {} });
    expect(campo('CPF')).toHaveValue('');
  });

  test('abrir um detalhe também é sair da página', async () => {
    abrir('/reclamados?cpf=9');
    await naAba('Reclamados');
    await irPara('Clientes');
    act(() => navegar('/clientes/c1'));
    act(() => navegar('/clientes'));
    await naAba('Clientes');
    await irPara('Reclamados');
    expect(endereco.params).toEqual({});
  });

  test('trocar de Escritório limpa as duas abas', async () => {
    abrir('/reclamados?cpf=9');
    await naAba('Reclamados');
    await irPara('Clientes');
    digitar('CPF', '123');
    await waitFor(() => expect(endereco.params).toEqual({ cpf: '123' }));
    pedidos = [];
    trocarEscritorio('esc-b');
    await naAba('Clientes');
    expect(endereco).toEqual({ path: '/clientes', params: {} });
    await irPara('Reclamados');
    expect(endereco).toEqual({ path: '/reclamados', params: {} });
    expect(pedidos.map((p) => p.params)).toEqual(pedidos.map(() => ({ limit: '20', offset: '0' })));
  });

  test('os filtros não vão para o armazenamento do navegador', async () => {
    const gravar = vi.spyOn(Storage.prototype, 'setItem');
    abrir('/clientes?cpf=123');
    await naAba('Clientes');
    await irPara('Reclamados');
    await irPara('Clientes');
    expect(endereco.params).toEqual({ cpf: '123' });
    expect(gravar).not.toHaveBeenCalled();
  });
});
