/**
 * "Novo Cliente" e "Novo Reclamado" em diálogo sobre a lista (spec unificar-paginas).
 * Usa o App inteiro num endereço, com os providers reais; só o fetch é falso.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation, useNavigate, type NavigateFunction } from 'react-router-dom';
import React from 'react';
import App from './App';
import { queryClient } from './lib/queryClient';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

type Row = Record<string, unknown>;
const TOTAL = 45; // três páginas

/** O que muda entre os dois cadastros. */
const CASOS = [
  {
    path: '/clientes',
    lista: 'Clientes',
    titulo: 'Novo Cliente',
    toast: 'Cliente cadastrado.',
    filtro: 'nome_completo=Ana',
    campo: 'Nome Completo',
    valor: 'Bruna Novaes',
    preencher: (d: HTMLElement) => preencher(d, {
      'Nome Completo': 'Bruna Novaes', CPF: '41113345632', 'Estado Civil': 'Solteiro',
    }),
    linkNoProcesso: 'Cadastrar novo cliente',
    picker: 'Cliente',
  },
  {
    path: '/reclamados',
    lista: 'Reclamados',
    titulo: 'Novo Reclamado',
    toast: 'Reclamado cadastrado.',
    filtro: 'nome=Ana',
    campo: 'Nome',
    valor: 'Bruna Novaes',
    preencher: (d: HTMLElement) => {
      preencher(d, { Tipo: 'pf' });
      preencher(d, { CPF: '41113345632', Nome: 'Bruna Novaes' });
    },
    linkNoProcesso: 'Cadastrar novo reclamado',
    picker: 'Reclamado',
  },
] as const;

const ENDERECO = { Logradouro: 'Rua A', Número: '10', Bairro: 'Centro', Cidade: 'Fortaleza', UF: 'CE', CEP: '60000000' };

const campo = (dialog: HTMLElement, label: string) =>
  within(dialog).getByRole(/^(Tipo|UF|Estado Civil)$/.test(label) ? 'combobox' : 'textbox', { name: label });

function preencher(dialog: HTMLElement, valores: Record<string, string>) {
  for (const [label, value] of Object.entries(valores)) fireEvent.change(campo(dialog, label), { target: { value } });
}

let role: string;
let clientes: Row[];
let reclamados: Row[];
let responderPost: (salvar: () => Response) => Response | Promise<Response>;
const fetchMock = vi.fn<[input: RequestInfo | URL, init?: RequestInit], Promise<Response>>();

beforeEach(() => {
  role = 'advogado';
  clientes = [{ cliente_id: 'c1', nome_completo: 'Ana Lima', cpf: '***', estado_civil: 'Solteiro', status: 'Ativo' }];
  reclamados = [{ reclamado_id: 'r1', tipo: 'pf', nome: 'Ana Souza', cpf: '***' }];
  responderPost = (salvar) => salvar();
  fetchMock.mockReset().mockImplementation(async (input, init) => {
    const path = String(input).split('?')[0];
    if (path === '/me') return json(200, { sub: 'u1', nome: 'Dra Ana', role });
    if (path === '/vinculos/me') {
      return json(200, { status: 'listado', vinculos: [{ vinculo_id: 'v1', user_id: 'u1', escritorio_id: 'e1', role: 'advogado' }] });
    }
    if (path === '/escritorios/e1') {
      return json(200, { status: 'ok', escritorio: { escritorio_id: 'e1', razao_social: 'X', nome_fantasia: 'Escritório Principal', cnpj: '' } });
    }
    if (init?.method === 'POST') {
      const body = JSON.parse(String(init.body)) as Row;
      return responderPost(() => {
        if (path === '/clientes') {
          const cliente = { cliente_id: 'c-novo', status: 'Ativo', ...body };
          clientes = [...clientes, cliente];
          return json(201, { status: 'criado', cliente });
        }
        const reclamado = { reclamado_id: 'r-novo', ...body };
        reclamados = [...reclamados, reclamado];
        return json(201, { status: 'criado', reclamado });
      });
    }
    if (path === '/clientes') return json(200, { status: 'ok', clientes, total: TOTAL });
    if (path === '/reclamados') return json(200, { status: 'ok', reclamados, total: TOTAL });
    if (path === '/processos') return json(200, { status: 'ok', processos: [], total: 0 });
    return json(404, { detail: 'não encontrado' });
  });
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => { vi.unstubAllGlobals(); queryClient.clear(); });

const posts = () => fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST');
const gets = (path: string) =>
  fetchMock.mock.calls.filter(([input, init]) => !init?.method && String(input).split('?')[0] === path).map(([input]) => String(input));

let endereco: string;
let navegar: NavigateFunction;
const Sonda: React.FC = () => {
  const { pathname, search } = useLocation();
  endereco = pathname + search;
  navegar = useNavigate();
  return null;
};
/** Parâmetros do endereço, fora o Escritório ativo (testado em App.escritorioAtivo.test.tsx). */
const query = () => {
  const params = new URLSearchParams(endereco.split('?')[1] ?? '');
  params.delete('escritorio_id');
  return Object.fromEntries(params);
};

/** Abre o App nos endereços (o último é o atual) e espera a sessão resolver. */
const abrir = async (...enderecos: string[]) => {
  render(<MemoryRouter initialEntries={enderecos}><App /><Sonda /></MemoryRouter>);
  await screen.findByRole('link', { name: /Processos/, hidden: true });
};

describe.each(CASOS)('$titulo', (caso) => {
  const abrirDialogo = async (url: string = caso.path) => {
    await abrir(url);
    fireEvent.click(await screen.findByRole('button', { name: caso.titulo }));
    return screen.findByRole('dialog', { name: caso.titulo });
  };

  test('o botão abre o diálogo com novo=1 no endereço, mantendo filtros e página', async () => {
    const dialog = await abrirDialogo(`${caso.path}?${caso.filtro}&page=2`);

    expect(within(dialog).getByRole('button', { name: 'Cadastrar' })).toBeInTheDocument();
    expect(endereco.split('?')[0]).toBe(caso.path);
    expect(query()).toEqual({ ...Object.fromEntries(new URLSearchParams(caso.filtro)), page: '2', novo: '1' });
  });

  const cadastrar = (dialog: HTMLElement) => fireEvent.click(within(dialog).getByRole('button', { name: 'Cadastrar' }));
  const preencherTudo = (dialog: HTMLElement) => {
    caso.preencher(dialog);
    preencher(dialog, ENDERECO);
  };
  const fechado = () => waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

  test('salvar fecha o diálogo, avisa e recarrega a lista, sem sair dela', async () => {
    const dialog = await abrirDialogo(`${caso.path}?${caso.filtro}&page=2`);
    preencherTudo(dialog);
    const antes = gets(caso.path).length;
    cadastrar(dialog);

    await fechado();
    expect(await screen.findByText(caso.toast)).toBeInTheDocument();
    expect(await screen.findByRole('cell', { name: caso.valor })).toBeInTheDocument();
    expect(posts().map(([input]) => String(input).split('?')[0])).toEqual([caso.path]);
    expect(gets(caso.path).length).toBeGreaterThan(antes);
    expect(endereco.split('?')[0]).toBe(caso.path);
    expect(query()).toEqual({ ...Object.fromEntries(new URLSearchParams(caso.filtro)), page: '2' });
  });

  test('o novo registro aparece nas opções do "Novo Processo"', async () => {
    // As opções já estavam em cache antes do cadastro.
    await abrir('/processos?novo=1');
    const processo = await screen.findByRole('dialog', { name: 'Novo Processo' });
    await waitFor(() => expect(gets(caso.path).length).toBeGreaterThan(0));
    fireEvent.click(within(processo).getByRole('link', { name: caso.linkNoProcesso }));

    const dialog = await screen.findByRole('dialog', { name: caso.titulo });
    expect(endereco).toBe(`${caso.path}?novo=1&escritorio_id=e1`);
    preencherTudo(dialog);
    cadastrar(dialog);
    await fechado();

    act(() => navegar('/processos?novo=1'));
    const input = within(await screen.findByRole('dialog', { name: 'Novo Processo' })).getByRole('combobox', { name: caso.picker });
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'Bruna' } });
    expect(await screen.findByRole('option', { name: /Bruna Novaes/ })).toBeInTheDocument();
  });

  test('erro da API aparece no diálogo com o que foi digitado, e a próxima tentativa o apaga', async () => {
    responderPost = () => json(409, { detail: 'CPF já cadastrado neste escritório.' });
    const dialog = await abrirDialogo();
    preencherTudo(dialog);
    cadastrar(dialog);

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('CPF já cadastrado neste escritório.');
    expect(campo(dialog, caso.campo)).toHaveValue(caso.valor);
    expect(campo(dialog, 'CPF')).toHaveValue('411.133.456-32');
    expect(campo(dialog, 'Cidade')).toHaveValue('Fortaleza');
    expect(query()).toEqual({ novo: '1' });

    // Uma tentativa barrada pela validação também apaga o erro anterior.
    preencher(dialog, { Cidade: '' });
    cadastrar(dialog);
    expect(await within(dialog).findByText('Cidade: campo obrigatório.')).toBeInTheDocument();
    expect(within(dialog).queryByText('CPF já cadastrado neste escritório.')).not.toBeInTheDocument();

    responderPost = (salvar) => salvar();
    preencher(dialog, { Cidade: 'Fortaleza' });
    cadastrar(dialog);
    await fechado();
    expect(await screen.findByText(caso.toast)).toBeInTheDocument();
  });

  test('enquanto salva, o botão fica ocupado e o diálogo não fecha', async () => {
    let concluir = () => {};
    responderPost = (salvar) => new Promise((resolve) => { concluir = () => resolve(salvar()); });
    const dialog = await abrirDialogo();
    preencherTudo(dialog);
    cadastrar(dialog);

    const salvando = await within(dialog).findByRole('button', { name: 'Salvando…' });
    expect(salvando).toBeDisabled();
    expect(salvando).toHaveAttribute('aria-busy', 'true');
    expect(within(dialog).getByRole('button', { name: 'Cancelar' })).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: 'Fechar' })).toBeDisabled();
    fireEvent.keyDown(dialog, { key: 'Escape' });
    fireEvent.submit(within(dialog).getByRole('form'));
    expect(screen.getByRole('dialog', { name: caso.titulo })).toBeInTheDocument();

    await waitFor(() => expect(posts()).toHaveLength(1));
    act(() => concluir());
    await fechado();
    expect(posts()).toHaveLength(1);
  });

  test('sair da lista enquanto salva não traz o usuário de volta', async () => {
    let concluir = () => {};
    responderPost = (salvar) => new Promise((resolve) => { concluir = () => resolve(salvar()); });
    const dialog = await abrirDialogo();
    preencherTudo(dialog);
    cadastrar(dialog);
    await waitFor(() => expect(posts()).toHaveLength(1));

    act(() => navegar('/processos')); // ex.: o botão Voltar do navegador
    act(() => concluir());
    expect(await screen.findByText(caso.toast)).toBeInTheDocument();
    expect(endereco).toBe('/processos?escritorio_id=e1');
  });

  test.each([
    ['Cancelar', (d: HTMLElement) => fireEvent.click(within(d).getByRole('button', { name: 'Cancelar' }))],
    ['X', (d: HTMLElement) => fireEvent.click(within(d).getByRole('button', { name: 'Fechar' }))],
    ['Escape', (d: HTMLElement) => fireEvent.keyDown(d, { key: 'Escape' })],
  ])('%s fecha sem enviar, e reabrir mostra o formulário vazio', async (_nome, fechar) => {
    const dialog = await abrirDialogo(`${caso.path}?page=2`);
    preencherTudo(dialog);
    fechar(dialog);
    await fechado();
    expect(query()).toEqual({ page: '2' });
    expect(posts()).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: caso.titulo }));
    const reaberto = await screen.findByRole('dialog', { name: caso.titulo });
    expect(campo(reaberto, caso.campo)).toHaveValue('');
    expect(campo(reaberto, 'Cidade')).toHaveValue('');
  });

  test('o assistente não vê o botão, e ?novo=1 não abre nada', async () => {
    role = 'assistente';
    await abrir(`${caso.path}?novo=1`);
    expect(await screen.findByRole('cell', { name: /^Ana/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: caso.titulo })).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('o admin também cadastra', async () => {
    role = 'admin';
    expect(await abrirDialogo()).toBeInTheDocument();
  });

  test('o endereço antigo do formulário abre o diálogo na lista e mantém a query string', async () => {
    await abrir('/dashboard', `${caso.path}/novo?${caso.filtro}&escritorio_id=e1`);
    expect(await screen.findByRole('dialog', { name: caso.titulo })).toBeInTheDocument();
    expect(endereco.split('?')[0]).toBe(caso.path);
    expect(query()).toEqual({ ...Object.fromEntries(new URLSearchParams(caso.filtro)), novo: '1' });
    expect(endereco).toContain('escritorio_id=e1');

    // replace: Voltar não passa de novo pelo endereço antigo.
    act(() => navegar(-1));
    await waitFor(() => expect(endereco.split('?')[0]).toBe('/dashboard'));
  });
});
