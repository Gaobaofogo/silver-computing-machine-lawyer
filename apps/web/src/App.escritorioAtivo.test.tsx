/**
 * Escritório ativo pelo endereço (spec unificar-paginas). Usa o App inteiro num
 * endereço, com os providers reais; só o fetch é falso. Ana tem Vínculo em A
 * (mais antigo, advogado) e em B (assistente), e cada Escritório tem linhas com
 * nomes próprios, para denunciar dados do outro na tela.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation, useNavigate, type NavigateFunction } from 'react-router-dom';
import React from 'react';
import App from './App';
import { queryClient } from './lib/queryClient';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const VINCULO_A = { vinculo_id: 'v-a', user_id: 'ana', escritorio_id: 'esc-a', role: 'advogado', created_at: '2024-01-01T00:00:00' };
const VINCULO_B = { vinculo_id: 'v-b', user_id: 'ana', escritorio_id: 'esc-b', role: 'assistente', created_at: '2025-01-01T00:00:00' };
const NOMES: Record<string, string> = { 'esc-a': 'Alfa', 'esc-b': 'Beta', 'esc-c': 'Gama' };
/** Total de Processos que o Dashboard de cada Escritório mostra: diz de qual Escritório ele é. */
const TOTAL_PROCESSOS: Record<string, number> = { Alfa: 11, Beta: 22, Gama: 33 };
const DASHBOARD_ALFA = 'Processos: 11';
const DASHBOARD_BETA = 'Processos: 22';
/** Rotas pedidas antes de o Escritório ser conhecido: as únicas sem o parâmetro. */
const SEM_ESCRITORIO = ['/auth/login', '/me', '/vinculos/me'];
const SEM_VINCULO = 'Você não tem vínculo com o escritório deste link.';

type Pedido = { method: string; path: string; params: URLSearchParams; escritorio: string | null };

/** Quem está logado; `null` é sem sessão. */
let usuario: string | null;
let papel: 'admin' | 'advogado';
let vinculos: Record<string, Array<Record<string, string>>>;
let pedidos: Pedido[];
/** Resposta de uma rota no lugar da padrão (ex.: demorada). */
let responder: (pedido: Pedido, padrao: () => Response) => Response | Promise<Response>;

const servidor = ({ method, path, params, escritorio }: Pedido, init?: RequestInit): Response => {
  if (path === '/auth/login') {
    usuario = (JSON.parse(String(init?.body)) as { login: string }).login;
    return json(200, { status: 'ok' });
  }
  if (!usuario) return json(401, { detail: 'nao autenticado' });
  if (path === '/me') return json(200, { sub: usuario, nome: usuario, role: papel });
  if (path === '/vinculos/me') return json(200, { status: 'listado', vinculos: vinculos[usuario] });
  if (path === '/escritorios') {
    return json(200, { status: 'ok', escritorios: [{ escritorio_id: 'esc-z', razao_social: 'Zeta Ltda', nome_fantasia: 'Zeta', cnpj: '' }] });
  }
  const porId = /^\/escritorios\/([^/]+)$/.exec(path);
  if (porId) {
    return json(200, { status: 'ok', escritorio: { escritorio_id: porId[1], nome_fantasia: `Escritório ${NOMES[porId[1]]}`, razao_social: 'X', cnpj: '' } });
  }
  // Como a API: sem o parâmetro, o Vínculo mais antigo.
  const nome = NOMES[escritorio ?? vinculos[usuario][0].escritorio_id];
  if (path.startsWith('/reports/')) return new Response('%PDF', { status: 200, headers: { 'Content-Type': 'application/pdf' } });
  if (method === 'POST') return json(201, { status: 'criado', processo: {} });
  if (path === '/painel') {
    return json(200, {
      status: 'ok',
      totais: { processos: TOTAL_PROCESSOS[nome], clientes: 1, reclamados: 1, movimentos: 0 },
      por_status: { Cadastrado: 1, 'Em Andamento': 0, Concluido: 0, Arquivado: 0 },
      publicacoes: { pendentes: 0, nao_lidas: 0 },
      sem_numero: 0,
      parados: { dias: 30, total: 0, processos: [] },
      ultimas_movimentacoes: [],
      valor_ativo: '0.00',
      por_area: ['Trabalhista', 'Civel', 'Previdenciario', 'Tributario', 'Penal'].map((area) => ({ area, total: 0 })),
      novos_por_mes: Array.from({ length: 12 }, (_, i) => ({ mes: `2026-${String(i + 1).padStart(2, '0')}`, total: 0 })),
    });
  }
  const total = 45; // três páginas
  if (path === '/clientes') {
    return json(200, { status: 'ok', total, clientes: [{ cliente_id: `c-${nome}`, nome_completo: `Cliente ${nome}`, cpf: '***', estado_civil: 'Solteiro', status: 'Ativo' }] });
  }
  if (path === '/reclamados') {
    return json(200, { status: 'ok', total, reclamados: [{ reclamado_id: `r-${nome}`, tipo: 'pf', nome: `Reclamado ${nome}`, cpf: '***' }] });
  }
  if (path === '/processos') {
    return json(200, { status: 'ok', total, processos: [{ processo_id: `p-${nome}`, numero_processo: `Processo ${nome}`, nome_cliente: `Cliente ${nome}`, nome_reclamado: `Reclamado ${nome}`, status: 'Ativo' }] });
  }
  // Um registro só existe no Escritório dele, como na API.
  if (path === `/processos/p-${nome}`) return json(200, { status: 'ok', processo: { processo_id: `p-${nome}`, numero_processo: `Processo ${nome}`, status: 'Ativo' } });
  if (path === `/clientes/c-${nome}`) return json(200, { status: 'ok', cliente: { cliente_id: `c-${nome}`, nome_completo: `Cliente ${nome}` } });
  if (path === `/reclamados/r-${nome}`) return json(200, { status: 'ok', reclamado: { reclamado_id: `r-${nome}`, tipo: 'pf', nome: `Reclamado ${nome}` } });
  if (path === '/publicacoes/busca') {
    return json(200, { status: 'ok', busca: { visao: 'propria', estado: 'em_dia', atualizado_em: '2026-12-28T08:06:00+00:00', desde: null, advogados_afetados: [], oabs_invalidas: [], busca_em_curso: false, falhou: false, buscar_agora_em: null } });
  }
  if (path === '/publicacoes') {
    return json(200, { status: 'ok', total, publicacoes: [{ publicacao_id: `pub-${nome}`, processo_id: `p-${nome}`, data_disponibilizacao: '2026-12-28', tipo: `Intimação ${nome}`, trecho: 'Teor', lida: true }] });
  }
  if (path === `/publicacoes/pub-${nome}`) {
    return json(200, { status: 'ok', publicacao: { publicacao_id: `pub-${nome}`, processo_id: `p-${nome}`, numero_processo: `Processo ${nome}`, data_disponibilizacao: '2026-12-28', tipo: `Intimação ${nome}`, texto: 'Teor', destinatarios: [], advogados: [] } });
  }
  if (path === '/movimentos') return json(200, { status: 'ok', total, movimentos: [] });
  return json(404, { detail: 'não encontrado' });
};

beforeEach(() => {
  usuario = 'ana';
  papel = 'advogado';
  vinculos = { ana: [VINCULO_A, VINCULO_B] };
  pedidos = [];
  responder = (_pedido, padrao) => padrao();
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://x');
    const pedido: Pedido = {
      method: init?.method ?? 'GET', path: url.pathname, params: url.searchParams,
      escritorio: url.searchParams.get('escritorio_id'),
    };
    pedidos.push(pedido);
    return responder(pedido, () => servidor(pedido, init));
  }));
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); queryClient.clear(); });

let endereco: string;
let enderecos: string[];
let navegar: NavigateFunction;
const Sonda: React.FC = () => {
  const { pathname, search } = useLocation();
  endereco = pathname + search;
  if (enderecos[enderecos.length - 1] !== endereco) enderecos.push(endereco);
  navegar = useNavigate();
  return null;
};

/** Abre o App no histórico dado (o último endereço é o atual). */
const abrir = (...historico: string[]) => {
  enderecos = [];
  return render(<MemoryRouter initialEntries={historico}><App /><Sonda /></MemoryRouter>);
};
const voltar = () => act(() => navegar(-1));
const seletor = () => screen.findByRole('combobox', { name: 'Selecionar escritório', hidden: true });
const trocarPara = async (id: string) => fireEvent.change(await seletor(), { target: { value: id } });
const pedidosDeNegocio = () => pedidos.filter((p) => !SEM_ESCRITORIO.includes(p.path));
const escritoriosPedidos = () => [...new Set(pedidosDeNegocio().map((p) => p.escritorio))];

describe('abrir um endereço sem o parâmetro', () => {
  test('acrescenta o Escritório do Vínculo mais antigo, mantendo os outros parâmetros', async () => {
    vinculos.ana = [VINCULO_B, VINCULO_A]; // a ordem da resposta não importa
    abrir('/clientes?nome_completo=Ana&page=2');

    expect(await screen.findByRole('cell', { name: 'Cliente Alfa' })).toBeInTheDocument();
    expect(endereco).toBe('/clientes?nome_completo=Ana&page=2&escritorio_id=esc-a');
    expect(await seletor()).toHaveValue('esc-a');
    const lista = pedidos.filter((p) => p.path === '/clientes');
    expect(lista).toHaveLength(1);
    expect(lista[0].params.get('nome_completo')).toBe('Ana');
    expect(lista[0].params.get('offset')).toBe('20');
  });

  test('não prende o Voltar', async () => {
    abrir('/processos', '/clientes');
    await screen.findByRole('cell', { name: 'Cliente Alfa' });

    voltar();
    expect(await screen.findByRole('heading', { name: 'Processos' })).toBeInTheDocument();
    expect(endereco).toBe('/processos?escritorio_id=esc-a');
  });
});

describe('abrir um endereço com o segundo Escritório', () => {
  test('o seletor e o papel são os dele, e todo pedido o leva, inclusive os primeiros', async () => {
    abrir('/clientes?escritorio_id=esc-b');

    expect(await screen.findByRole('cell', { name: 'Cliente Beta' })).toBeInTheDocument();
    expect(await seletor()).toHaveValue('esc-b');
    expect(screen.getByText('Assistente')).toBeInTheDocument();
    expect(screen.queryByText('Advogado')).not.toBeInTheDocument();
    expect(enderecos).toEqual(['/clientes?escritorio_id=esc-b']);

    expect(pedidosDeNegocio().map((p) => p.path)).toEqual(expect.arrayContaining(['/escritorios/esc-a', '/clientes']));
    expect(escritoriosPedidos()).toEqual(['esc-b']);
    const gerais = pedidos.filter((p) => SEM_ESCRITORIO.includes(p.path));
    expect(gerais.map((p) => p.path)).toEqual(expect.arrayContaining(['/me', '/vinculos/me']));
    expect(gerais.map((p) => p.escritorio)).toEqual(gerais.map(() => null));
  });

  test('o PDF é pedido no Escritório ativo, junto dos filtros', async () => {
    vi.stubGlobal('URL', class extends URL { static createObjectURL = () => 'blob:x'; static revokeObjectURL = () => {}; });
    abrir('/processos?area=Civel&escritorio_id=esc-b');
    await screen.findByRole('cell', { name: 'Processo Beta' });

    fireEvent.click(screen.getByRole('button', { name: 'Gerar PDF' }));
    await waitFor(() => expect(pedidos.filter((p) => p.path.startsWith('/reports/')).length).toBeGreaterThan(0));
    const [pdf] = pedidos.filter((p) => p.path.startsWith('/reports/'));
    expect(Object.fromEntries(pdf.params)).toEqual({ area: 'Civel', escritorio_id: 'esc-b' });
  });

  test('o parâmetro vazio conta como ausente', async () => {
    abrir('/clientes?nome_completo=Ana&escritorio_id=');

    expect(await screen.findByRole('cell', { name: 'Cliente Alfa' })).toBeInTheDocument();
    expect(endereco).toBe('/clientes?nome_completo=Ana&escritorio_id=esc-a');
    expect(pedidos.filter((p) => p.path === '/clientes').map((p) => p.escritorio)).toEqual(['esc-a']);
    expect(pedidos.some((p) => p.escritorio === '')).toBe(false);
    expect(screen.queryByText(SEM_VINCULO)).not.toBeInTheDocument();
  });
});

describe('abrir um endereço com um Escritório em que o usuário não tem Vínculo', () => {
  test.each(['esc-c', 'nao-e-um-id'])('%s: avisa uma vez e abre o Dashboard do Vínculo mais antigo', async (id) => {
    vinculos.ana = [VINCULO_B, VINCULO_A];
    abrir('/processos?escritorio_id=esc-b', `/clientes?nome_completo=Ana&escritorio_id=${id}`);

    expect(await screen.findByRole('link', { name: DASHBOARD_ALFA })).toBeInTheDocument();
    expect(endereco).toBe('/dashboard?escritorio_id=esc-a');
    expect(await seletor()).toHaveValue('esc-a');
    expect(screen.getAllByText(SEM_VINCULO)).toHaveLength(1);
    // Nem a tela recusada nem o Escritório dela chegam a ser pedidos.
    expect(pedidos.filter((p) => p.params.has('nome_completo'))).toEqual([]);
    expect(escritoriosPedidos()).toEqual(['esc-a']);

    voltar();
    expect(await screen.findByRole('cell', { name: 'Processo Beta' })).toBeInTheDocument();
    expect(endereco).toBe('/processos?escritorio_id=esc-b');
    expect(screen.getAllByText(SEM_VINCULO)).toHaveLength(1);
  });

  test.each(['esc-a', 'esc-b'])('com %s já ativo nesta aba, também vai para o mais antigo', async (ativo) => {
    abrir(`/processos?escritorio_id=${ativo}`);
    await screen.findByRole('cell', { name: `Processo ${NOMES[ativo]}` });
    pedidos = [];
    act(() => navegar('/clientes?escritorio_id=esc-c'));

    expect(await screen.findByRole('link', { name: DASHBOARD_ALFA })).toBeInTheDocument();
    expect(endereco).toBe('/dashboard?escritorio_id=esc-a');
    expect(screen.getAllByText(SEM_VINCULO)).toHaveLength(1);
    expect(escritoriosPedidos()).toEqual(['esc-a']);
    expect(pedidos.filter((p) => p.path === '/clientes' && p.params.get('limit') !== '0')).toEqual([]);

    voltar();
    expect(await screen.findByRole('cell', { name: `Processo ${NOMES[ativo]}` })).toBeInTheDocument();
    expect(endereco).toBe(`/processos?escritorio_id=${ativo}`);
  });
});

describe('trocar de Escritório no seletor', () => {
  test('abre o mesmo caminho só com o novo Escritório, sem filtros, página nem dados do anterior', async () => {
    abrir('/clientes?nome_completo=Ana&page=2');
    await screen.findByRole('cell', { name: 'Cliente Alfa' });
    // A resposta de B demora: enquanto isso, nada de A pode continuar na tela.
    let liberar = () => {};
    const espera = new Promise<void>((resolve) => { liberar = resolve; });
    responder = async (pedido, padrao) => { if (pedido.path === '/clientes') await espera; return padrao(); };
    pedidos = [];
    await trocarPara('esc-b');

    expect(endereco).toBe('/clientes?escritorio_id=esc-b');
    expect(await seletor()).toHaveValue('esc-b');
    expect(screen.queryByText('Cliente Alfa')).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /Nome/ })).toHaveValue('');
    await act(async () => liberar());
    expect(await screen.findByRole('cell', { name: 'Cliente Beta' })).toBeInTheDocument();
    expect(escritoriosPedidos()).toEqual(['esc-b']);
    expect(pedidos.filter((p) => p.path === '/clientes').map((p) => Object.fromEntries(p.params)))
      .toEqual([{ limit: '20', offset: '0', escritorio_id: 'esc-b' }]);
  });

  test('descarta o texto que ainda não tinha virado filtro', async () => {
    abrir('/clientes');
    await screen.findByRole('cell', { name: 'Cliente Alfa' });
    fireEvent.change(screen.getByRole('textbox', { name: /Nome/ }), { target: { value: 'Ana' } });
    await trocarPara('esc-b');
    await screen.findByRole('cell', { name: 'Cliente Beta' });

    expect(screen.getByRole('textbox', { name: /Nome/ })).toHaveValue('');
    await act(() => new Promise((resolve) => { setTimeout(resolve, 500); }));
    expect(endereco).toBe('/clientes?escritorio_id=esc-b');
  });

  test('fecha o diálogo aberto', async () => {
    abrir('/processos?novo=1');
    await screen.findByRole('dialog', { name: 'Novo Processo' });
    await trocarPara('esc-b');

    expect(await screen.findByRole('cell', { name: 'Processo Beta' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(endereco).toBe('/processos?escritorio_id=esc-b');
  });

  test('Voltar retorna ao Escritório anterior, com endereço, seletor e dados dele', async () => {
    abrir('/clientes?nome_completo=Ana');
    await screen.findByRole('cell', { name: 'Cliente Alfa' });
    await trocarPara('esc-b');
    await screen.findByRole('cell', { name: 'Cliente Beta' });
    pedidos = [];
    voltar();

    expect(screen.queryByText('Cliente Beta')).not.toBeInTheDocument();
    expect(await screen.findByRole('cell', { name: 'Cliente Alfa' })).toBeInTheDocument();
    expect(endereco).toBe('/clientes?nome_completo=Ana&escritorio_id=esc-a');
    expect(await seletor()).toHaveValue('esc-a');
    expect(screen.getByText('Advogado')).toBeInTheDocument();
    expect(escritoriosPedidos()).toEqual(['esc-a']);
  });

  test.each([
    ['/processos/p-Alfa', 'Processo Alfa', '/processos', 'Processo Beta'],
    ['/clientes/c-Alfa', 'Cliente Alfa', '/clientes', 'Cliente Beta'],
    ['/reclamados/r-Alfa', 'Reclamado (PF)', '/reclamados', 'Reclamado Beta'],
    ['/publicacoes/pub-Alfa', 'Intimação Alfa', '/publicacoes', 'Intimação Beta'],
  ])('no detalhe %s, abre a lista do novo Escritório; Voltar retorna ao registro', async (detalhe, titulo, lista, linha) => {
    abrir(detalhe);
    expect(await screen.findByRole('heading', { name: titulo })).toBeInTheDocument();
    pedidos = [];
    await trocarPara('esc-b');

    expect(await screen.findByRole('cell', { name: linha })).toBeInTheDocument();
    expect(endereco).toBe(`${lista}?escritorio_id=esc-b`);
    expect(escritoriosPedidos()).toEqual(['esc-b']);
    expect(pedidos.filter((p) => p.path === detalhe)).toEqual([]);

    voltar();
    expect(await screen.findByRole('heading', { name: titulo })).toBeInTheDocument();
    expect(endereco).toBe(`${detalhe}?escritorio_id=esc-a`);
    expect(await seletor()).toHaveValue('esc-a');
    expect(pedidos.filter((p) => p.path === detalhe).map((p) => p.escritorio)).toEqual(['esc-a']);
  });

  test('Voltar enquanto um Processo é salvo não traz de volta o Escritório em que ele foi salvo', async () => {
    abrir('/clientes?escritorio_id=esc-b', '/processos?novo=1&escritorio_id=esc-a');
    const dialog = await screen.findByRole('dialog', { name: 'Novo Processo' });
    for (const [label, opcao] of [['Cliente', /Cliente Alfa/], ['Reclamado', /Reclamado Alfa/]] as const) {
      const campo = within(dialog).getByRole('combobox', { name: label });
      await waitFor(() => { fireEvent.focus(campo); fireEvent.change(campo, { target: { value: 'Alfa' } }); expect(screen.getByRole('option', { name: opcao })).toBeInTheDocument(); });
      fireEvent.click(screen.getByRole('option', { name: opcao }));
    }
    fireEvent.change(within(dialog).getByRole('combobox', { name: 'Área' }), { target: { value: 'Trabalhista' } });
    fireEvent.change(within(dialog).getByRole('combobox', { name: 'Rito' }), { target: { value: 'Ordinario' } });
    let concluir = () => {};
    responder = (pedido, padrao) =>
      (pedido.method === 'POST' ? new Promise((resolve) => { concluir = () => resolve(padrao()); }) : padrao());
    fireEvent.click(within(dialog).getByRole('button', { name: /Cadastrar|Salvar/ }));
    await waitFor(() => expect(pedidos.filter((p) => p.method === 'POST').map((p) => p.escritorio)).toEqual(['esc-a']));
    voltar();
    await screen.findByRole('cell', { name: 'Cliente Beta' });
    await act(async () => concluir());

    expect(await screen.findByText('Processo cadastrado com sucesso.')).toBeInTheDocument();
    expect(endereco).toBe('/clientes?escritorio_id=esc-b');
    expect(await seletor()).toHaveValue('esc-b');
  });
});

describe('navegar dentro do Escritório', () => {
  test('da Publicação para o Processo dela, o link leva o Escritório', async () => {
    abrir('/publicacoes?escritorio_id=esc-b');
    fireEvent.click(await screen.findByRole('cell', { name: 'Intimação Beta' }));

    expect(await screen.findByRole('link', { name: 'Processo Beta' }))
      .toHaveAttribute('href', '/processos/p-Beta?escritorio_id=esc-b');
    expect(endereco).toBe('/publicacoes/pub-Beta?escritorio_id=esc-b');
  });

  test('abrir uma linha e clicar na sidebar mantêm o Escritório, cada um com uma entrada no histórico', async () => {
    abrir('/processos?escritorio_id=esc-b');
    fireEvent.click(await screen.findByRole('cell', { name: 'Processo Beta' }));
    await waitFor(() => expect(endereco).toBe('/processos/p-Beta?escritorio_id=esc-b'));

    fireEvent.click(await screen.findByRole('link', { name: 'Partes' }));
    expect(await screen.findByRole('cell', { name: 'Cliente Beta' })).toBeInTheDocument();
    expect(endereco).toBe('/clientes?escritorio_id=esc-b');
    expect(escritoriosPedidos()).toEqual(['esc-b']);

    voltar();
    expect(endereco).toBe('/processos/p-Beta?escritorio_id=esc-b');
    voltar();
    expect(endereco).toBe('/processos?escritorio_id=esc-b');
  });

  test.each([
    ['/', '/dashboard?escritorio_id=esc-b'],
    ['/processos/novo', '/processos?escritorio_id=esc-b&novo=1'],
    ['/relatorios', '/processos?escritorio_id=esc-b'],
  ])('o redirecionamento de %s mantém o Escritório', async (de, para) => {
    abrir(`${de}?escritorio_id=esc-b`);
    await seletor();
    await waitFor(() => expect(endereco).toBe(para));
    expect(escritoriosPedidos()).toEqual(['esc-b']);
  });
});

describe('links levam o Escritório ativo, para abrir em outra aba do navegador', () => {
  const destinos = () => screen.getAllByRole('link', { hidden: true }).map((a) => a.getAttribute('href') ?? '');
  const sem = (id: string) => destinos().filter((h) => new URL(h, 'http://x').searchParams.get('escritorio_id') !== id);

  test.each([
    ['/dashboard', DASHBOARD_BETA, '/processos?escritorio_id=esc-b'],
    ['/processos?novo=1', 'Cadastrar novo cliente', '/clientes?novo=1&escritorio_id=esc-b'],
    ['/processos?novo=1', 'Cadastrar novo reclamado', '/reclamados?novo=1&escritorio_id=esc-b'],
    ['/processos/p-Beta', 'Gerenciar usuários', '/admin/usuarios?escritorio_id=esc-b'],
    ['/admin/escritorios', 'Editar', '/admin/escritorios/esc-z/edit?escritorio_id=esc-b'],
    ['/admin/escritorios', 'Novo escritório', '/admin/escritorios/new?escritorio_id=esc-b'],
    ['/welcome', 'Gerenciar usuários', '/admin/usuarios?escritorio_id=esc-b'],
    ['/welcome', 'Gerenciar escritórios', '/admin/escritorios?escritorio_id=esc-b'],
  ])('em %s, o link "%s" e todos os outros, sidebar inclusive', async (pagina, nome, href) => {
    papel = 'admin';
    if (pagina === '/welcome') vinculos.ana = [VINCULO_B];
    const [caminho, query = ''] = pagina.split('?');
    abrir(pagina === '/welcome' ? pagina : `${caminho}?${query ? `${query}&` : ''}escritorio_id=esc-b`);

    expect(await screen.findByRole('link', { name: nome })).toHaveAttribute('href', href);
    expect(destinos()).toContain('/processos?escritorio_id=esc-b');
    expect(sem('esc-b')).toEqual([]);
  });

  test('os endereços dos links acompanham a troca', async () => {
    abrir('/dashboard');
    expect(await screen.findByRole('link', { name: DASHBOARD_ALFA })).toHaveAttribute('href', '/processos?escritorio_id=esc-a');
    expect(sem('esc-a')).toEqual([]);
    await trocarPara('esc-b');

    expect(await screen.findByRole('link', { name: DASHBOARD_BETA })).toHaveAttribute('href', '/processos?escritorio_id=esc-b');
    expect(sem('esc-b')).toEqual([]);
  });

  test('sem nenhum Vínculo, os links de /welcome ficam sem o parâmetro', async () => {
    papel = 'admin';
    vinculos.ana = [];
    abrir('/welcome');
    expect(await screen.findByRole('link', { name: 'Gerenciar usuários' })).toHaveAttribute('href', '/admin/usuarios');
    await seletor();
    expect(destinos().filter((h) => h.includes('escritorio_id'))).toEqual([]);
  });
});

describe('/login e /welcome', () => {
  const entrar = async (login: string) => {
    fireEvent.change(await screen.findByLabelText(/Identificador/), { target: { value: login } });
    fireEvent.change(screen.getByLabelText(/Senha/), { target: { value: 'pw' } });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));
  };

  test('nunca recebem o parâmetro; depois do login vale o Vínculo mais antigo', async () => {
    usuario = null;
    abrir('/login');
    await entrar('ana');

    expect(await screen.findByRole('link', { name: DASHBOARD_ALFA })).toBeInTheDocument();
    expect(endereco).toBe('/dashboard?escritorio_id=esc-a');
    expect(enderecos.filter((e) => e.startsWith('/login'))).toEqual(['/login']);
    expect(escritoriosPedidos()).toEqual(['esc-a']);
  });

  test('sem nenhum Vínculo, /welcome fica sem o parâmetro', async () => {
    vinculos.ana = [];
    abrir('/clientes?escritorio_id=esc-a');

    expect(await screen.findByText('Sem vínculo')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Bem-vindo ao Judis' })).toBeInTheDocument();
    expect(endereco).toBe('/welcome');
    expect(screen.queryByText(SEM_VINCULO)).not.toBeInTheDocument();
  });

  test('em /welcome, o seletor leva ao Dashboard do Escritório escolhido', async () => {
    abrir('/welcome');
    expect(await seletor()).toHaveValue('esc-a');
    expect(endereco).toBe('/welcome');
    await trocarPara('esc-b');

    expect(endereco).toBe('/dashboard?escritorio_id=esc-b');
    expect(await screen.findByRole('link', { name: DASHBOARD_BETA })).toBeInTheDocument();
  });

  test('entrar como outro usuário não usa o Escritório nem os dados do primeiro', async () => {
    // Bia também tem Vínculo em B, mas o mais antigo dela é em A.
    vinculos.bia = [{ ...VINCULO_A, user_id: 'bia' }, { ...VINCULO_B, user_id: 'bia' }];
    abrir('/processos?escritorio_id=esc-b');
    await screen.findByRole('cell', { name: 'Processo Beta' });
    act(() => navegar('/login'));
    expect(endereco).toBe('/login');
    pedidos = [];
    await entrar('bia');

    expect(await screen.findByRole('link', { name: DASHBOARD_ALFA })).toBeInTheDocument();
    expect(endereco).toBe('/dashboard?escritorio_id=esc-a');
    expect(await seletor()).toHaveValue('esc-a');
    expect(escritoriosPedidos()).toEqual(['esc-a']);
  });
});

test('com um Vínculo só, nada muda além do endereço', async () => {
  vinculos.ana = [VINCULO_B];
  abrir('/processos');
  expect(await screen.findByRole('cell', { name: 'Processo Beta' })).toBeInTheDocument();
  expect(endereco).toBe('/processos?escritorio_id=esc-b');
  expect(within(await seletor()).getAllByRole('option').map((o) => o.textContent)).toEqual(['Escritório Beta']);
});

test('nada do Escritório ativo é lido ou guardado no navegador', async () => {
  document.cookie = 'active_escritorio_id=esc-b'; // sobra da versão anterior
  const gravar = vi.spyOn(Storage.prototype, 'setItem');
  const ler = vi.spyOn(Storage.prototype, 'getItem');
  const cookie = vi.spyOn(document, 'cookie', 'set');
  const lerCookie = vi.spyOn(document, 'cookie', 'get');
  abrir('/clientes');
  expect(await screen.findByRole('cell', { name: 'Cliente Alfa' })).toBeInTheDocument();
  await trocarPara('esc-b');
  expect(await screen.findByRole('cell', { name: 'Cliente Beta' })).toBeInTheDocument();

  for (const acesso of [gravar, ler, cookie, lerCookie]) expect(acesso).not.toHaveBeenCalled();
  vi.restoreAllMocks();
  document.cookie = 'active_escritorio_id=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
});

describe('quando os Vínculos não carregam', () => {
  const ERRO = 'Não foi possível carregar seus vínculos.';
  /** Resposta de /vinculos/me no lugar da padrão; null volta ao normal. */
  let falha: (() => Response) | null;
  beforeEach(() => {
    falha = () => json(500, { detail: 'Internal Server Error' });
    responder = ({ path }, padrao) => (path === '/vinculos/me' && falha ? falha() : padrao());
  });

  test('fica no mesmo endereço com um erro, e Tentar novamente abre a tela', async () => {
    abrir('/clientes?nome_completo=Ana&escritorio_id=esc-b');
    expect(await screen.findByText(ERRO)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Bem-vindo ao Judis' })).not.toBeInTheDocument();
    expect(screen.queryByText('Sem vínculo')).not.toBeInTheDocument(); // não se sabe
    expect(pedidosDeNegocio()).toEqual([]);

    // Outra falha: o erro continua e dá para tentar de novo.
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    await waitFor(() => expect(pedidos.filter((p) => p.path === '/vinculos/me')).toHaveLength(2));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Tentar novamente' })).toBeEnabled());
    expect(screen.getByText(ERRO)).toBeInTheDocument();

    falha = null;
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(await screen.findByRole('cell', { name: 'Cliente Beta' })).toBeInTheDocument();
    expect(screen.queryByText(ERRO)).not.toBeInTheDocument();
    expect(enderecos).toEqual(['/clientes?nome_completo=Ana&escritorio_id=esc-b']);
  });

  test('falha de rede também', async () => {
    falha = () => { throw new TypeError('Failed to fetch'); };
    abrir('/processos');
    expect(await screen.findByText(ERRO)).toBeInTheDocument();
    expect(endereco).toBe('/processos');
  });

  test('se a nova tentativa mostra que não há Vínculo, vai para /welcome', async () => {
    vinculos.ana = [];
    abrir('/clientes');
    await screen.findByText(ERRO);
    falha = null;
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(await screen.findByRole('heading', { name: 'Bem-vindo ao Judis' })).toBeInTheDocument();
    expect(endereco).toBe('/welcome');
  });

  test('o erro de um usuário não vale para o próximo, sem Vínculo', async () => {
    vinculos.bia = [];
    abrir('/clientes');
    await screen.findByText(ERRO);
    act(() => navegar('/login'));
    falha = null;
    fireEvent.change(await screen.findByLabelText(/Identificador/), { target: { value: 'bia' } });
    fireEvent.change(screen.getByLabelText(/Senha/), { target: { value: 'pw' } });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByRole('heading', { name: 'Bem-vindo ao Judis' })).toBeInTheDocument();
    expect(screen.queryByText(ERRO)).not.toBeInTheDocument();
  });
});
