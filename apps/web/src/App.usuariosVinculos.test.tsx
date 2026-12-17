/**
 * Usuários com os Vínculos (spec unificar-paginas), no App inteiro: o endereço
 * antigo /admin/vinculos, a sidebar e o efeito, no Escritório ativo, de o admin
 * mudar o próprio Vínculo. Providers reais; só o fetch é falso. Ana é admin com
 * Vínculo em A (mais antigo, advogado) e em B (assistente); Bob só em A.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation, useNavigate, type NavigateFunction } from 'react-router-dom';
import React from 'react';
import App from './App';
import { queryClient } from './lib/queryClient';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

type VinculoFake = { vinculo_id: string; user_id: string; escritorio_id: string; role: string; created_at: string };
const ANA_A: VinculoFake = { vinculo_id: 'v-ana-a', user_id: 'ana', escritorio_id: 'esc-a', role: 'advogado', created_at: '2024-01-01T00:00:00' };
const ANA_B: VinculoFake = { vinculo_id: 'v-ana-b', user_id: 'ana', escritorio_id: 'esc-b', role: 'assistente', created_at: '2025-01-01T00:00:00' };
const BOB_A: VinculoFake = { vinculo_id: 'v-bob-a', user_id: 'bob', escritorio_id: 'esc-a', role: 'assistente', created_at: '2025-06-01T00:00:00' };
const NOMES: Record<string, string> = { 'esc-a': 'Escritório Alfa', 'esc-b': 'Escritório Beta' };

let papelGlobal: string;
let vinculos: VinculoFake[];
/** GET /escritorios/{id} responde 500. */
let escritoriosFalham: boolean;
/** Usuários além de Ana e Bob. */
let outros: Array<Record<string, unknown>>;
let criados: Array<Record<string, unknown>>;

beforeEach(() => {
  papelGlobal = 'admin';
  vinculos = [ANA_A, ANA_B, BOB_A];
  escritoriosFalham = false;
  criados = [];
  outros = [];
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input).split('?')[0];
    const method = init?.method ?? 'GET';
    if (path === '/me') return json(200, { sub: 'ana', nome: 'Ana', role: papelGlobal });
    if (path === '/vinculos/me') return json(200, { vinculos: vinculos.filter((v) => v.user_id === 'ana') });
    if (path === '/users' && method === 'POST') {
      const body = JSON.parse(String(init?.body));
      criados.push(body);
      const vinculo = body.escritorio_id
        ? { vinculo_id: 'v-caio', user_id: 'caio', escritorio_id: body.escritorio_id, role: body.role, created_at: '2026-01-01T00:00:00' }
        : null;
      return json(201, { user_id: 'caio', login: body.login, nome: body.nome, role: body.role, ativo: true, vinculo });
    }
    if (path === '/users') {
      return json(200, { users: [
        { user_id: 'ana', login: 'ana', nome: 'Ana Lima', role: 'admin', ativo: true },
        { user_id: 'bob', login: 'bob', nome: 'Bob Reis', role: 'assistente', ativo: true },
        ...outros,
      ] });
    }
    if (path === '/vinculos' && method === 'POST') {
      const vinculo = { ...JSON.parse(String(init?.body)), vinculo_id: 'v-novo', created_at: '2026-01-01T00:00:00' };
      vinculos = [...vinculos, vinculo];
      return json(201, { status: 'criado', vinculo });
    }
    const [, recurso, id, sub] = path.split('/');
    if (recurso === 'vinculos' && method === 'DELETE') {
      vinculos = vinculos.filter((v) => v.vinculo_id !== id);
      return json(200, { status: 'deletado' });
    }
    if (recurso === 'vinculos' && id === 'escritorio') return json(200, { vinculos: vinculos.filter((v) => v.escritorio_id === sub) });
    if (recurso === 'escritorios' && escritoriosFalham) return json(500, { detail: 'Internal Server Error' });
    if (recurso === 'escritorios' && NOMES[id]) {
      return json(200, { escritorio: { escritorio_id: id, nome_fantasia: NOMES[id], razao_social: 'X', cnpj: '' } });
    }
    return json(404, { detail: 'não encontrado' });
  }));
});
afterEach(() => { vi.unstubAllGlobals(); queryClient.clear(); });

let endereco: string;
let navegar: NavigateFunction;
const Sonda: React.FC = () => {
  const { pathname, search } = useLocation();
  endereco = pathname + search;
  navegar = useNavigate();
  return null;
};
const abrir = (...historico: string[]) =>
  render(<MemoryRouter initialEntries={historico}><App /><Sonda /></MemoryRouter>);

const tabela = () => screen.findByRole('table', { name: 'Usuários' });
const linha = async (nome: string) => (await within(await tabela()).findByText(nome)).closest('tr') as HTMLElement;
const seletor = () => screen.getByRole('combobox', { name: 'Selecionar escritório' });
const sidebar = () => within(screen.getByRole('complementary'));
const LINK_RECUSADO = 'Você não tem vínculo com o escritório deste link.';
const removerDe = async (nome: string) => {
  fireEvent.click(await within(await linha(nome)).findByRole('button', { name: 'Remover vínculo' }));
  fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Remover' }));
};

test.each([
  ['/admin/vinculos?escritorio_id=esc-b', 'vinculados', 'Vinculados', 'esc-b'],
  ['/admin/vinculos?role=advogado&page=2', 'advogado', 'Advogado', 'esc-a'],
  ['/admin/vinculos?role=assistente&escritorio_id=esc-a', 'assistente', 'Assistente', 'esc-a'],
  ['/admin/vinculos?role=outro', 'vinculados', 'Vinculados', 'esc-a'],
])('%s abre Usuários com o filtro equivalente, no mesmo Escritório, sem prender o Voltar', async (de, vinculo, opcao, escritorio) => {
  abrir('/admin/escritorios?escritorio_id=esc-a', de);
  expect(await screen.findByLabelText('Neste escritório')).toHaveDisplayValue(opcao);
  const [path, query] = endereco.split('?');
  expect(path).toBe('/admin/usuarios');
  expect(Object.fromEntries(new URLSearchParams(query))).toEqual({ vinculo, escritorio_id: escritorio });
  act(() => navegar(-1));
  expect(endereco).toBe('/admin/escritorios?escritorio_id=esc-a');
});

test('/admin/vinculos continua só para admin', async () => {
  papelGlobal = 'advogado';
  abrir('/admin/vinculos?role=advogado');
  await waitFor(() => expect(endereco).toBe('/login'));
  expect(screen.queryByRole('table', { name: 'Usuários' })).not.toBeInTheDocument();
});

test('a sidebar do admin tem Usuários e não tem Vínculos', async () => {
  abrir('/admin/usuarios');
  await linha('Ana Lima');
  expect(screen.getByRole('link', { name: 'Usuários' })).toHaveAttribute('aria-current', 'page');
  expect(screen.queryByRole('link', { name: 'Vínculos' })).not.toBeInTheDocument();
});

test('trocar de Escritório no seletor troca os Vínculos da coluna', async () => {
  abrir('/admin/usuarios');
  expect(await within(await linha('Bob Reis')).findByText('Assistente')).toBeInTheDocument();
  fireEvent.change(seletor(), { target: { value: 'esc-b' } });
  expect(await within(await linha('Bob Reis')).findByText('Sem vínculo')).toBeInTheDocument();
  expect(within(await linha('Ana Lima')).getByText('Assistente')).toBeInTheDocument();
});

test('remover o próprio Vínculo no Escritório ativo leva ao mais antigo que resta', async () => {
  abrir('/admin/usuarios?escritorio_id=esc-b');
  await removerDe('Ana Lima');

  await waitFor(() => expect(endereco).toBe('/admin/usuarios?escritorio_id=esc-a'));
  expect(await within(await linha('Bob Reis')).findByText('Assistente')).toBeInTheDocument();
  expect(seletor()).toHaveValue('esc-a');
  expect(within(seletor()).getAllByRole('option').map((o) => o.textContent)).toEqual(['Escritório Alfa']);
  expect(sidebar().getByText('Advogado')).toBeInTheDocument();
  expect(screen.getByText('Vínculo removido.')).toBeInTheDocument();
  expect(screen.queryByText(LINK_RECUSADO)).not.toBeInTheDocument();
});

test('remover o próprio e último Vínculo leva a /welcome', async () => {
  vinculos = [ANA_A, BOB_A];
  abrir('/admin/usuarios');
  await removerDe('Ana Lima');
  expect(await screen.findByRole('heading', { name: 'Bem-vindo ao Judis' })).toBeInTheDocument();
  expect(endereco).toBe('/welcome');
  expect(screen.queryByText(LINK_RECUSADO)).not.toBeInTheDocument();
  expect(sidebar().getByText('Sem vínculo')).toBeInTheDocument();
});

test('criar o próprio Vínculo atualiza o papel no cartão da sidebar', async () => {
  abrir('/admin/usuarios');
  await within(await linha('Bob Reis')).findByText('Assistente');
  expect(sidebar().getByText('Advogado')).toBeInTheDocument();
  // Outro admin removeu o Vínculo da Ana; a tabela já sabe, o cartão ainda não.
  vinculos = vinculos.filter((v) => v !== ANA_A);
  await act(() => queryClient.invalidateQueries());
  fireEvent.click(await within(await linha('Ana Lima')).findByRole('button', { name: 'Vincular' }));
  const dialogo = within(screen.getByRole('dialog', { name: 'Vincular usuário' }));
  fireEvent.change(dialogo.getByLabelText(/^Papel/), { target: { value: 'assistente' } });
  fireEvent.click(dialogo.getByRole('button', { name: 'Vincular' }));

  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(await sidebar().findByText('Assistente')).toBeInTheDocument();
  expect(sidebar().queryByText('Advogado')).not.toBeInTheDocument();
  expect(endereco).toBe('/admin/usuarios?escritorio_id=esc-a');
});

describe('a confirmação de "Remover vínculo" aberta em A fecha como cancelada ao trocar de Escritório', () => {
  test.each([
    ['pelo Voltar', () => act(() => navegar(-1))],
    ['por um link', () => act(() => navegar('/admin/usuarios?escritorio_id=esc-b'))],
    ['pelo seletor', () => fireEvent.change(screen.getByRole('combobox', { name: 'Selecionar escritório', hidden: true }), { target: { value: 'esc-b' } })],
  ])('%s', async (_como, trocar) => {
    abrir('/admin/usuarios?escritorio_id=esc-b', '/admin/usuarios?escritorio_id=esc-a');
    fireEvent.click(await within(await linha('Bob Reis')).findByRole('button', { name: 'Remover vínculo' }));
    await screen.findByRole('alertdialog', { name: 'Remover vínculo?' });
    trocar();

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    // O diálogo não deixa a página atrás dele escondida nem sem cliques.
    expect(await within(await linha('Bob Reis')).findByText('Sem vínculo')).toBeInTheDocument();
    expect(endereco).toBe('/admin/usuarios?escritorio_id=esc-b');
    expect(document.body.style.pointerEvents).not.toBe('none');
    expect(vinculos).toContain(BOB_A);
  });
});

describe('com Vínculo, mas sem os dados do Escritório (GET /escritorios/{id} falhou)', () => {
  beforeEach(() => { escritoriosFalham = true; });

  test('mostra os Vínculos do Escritório ativo, sem pedir que o admin se vincule', async () => {
    abrir('/admin/usuarios?escritorio_id=esc-a');
    expect(await within(await linha('Bob Reis')).findByText('Assistente')).toBeInTheDocument();
    expect(screen.getByText('Os vínculos são do escritório ativo.')).toBeInTheDocument();
    expect(screen.queryByText(/vincule-se/)).not.toBeInTheDocument();
    expect(screen.getByLabelText('Neste escritório')).toBeEnabled();
  });

  test('remove e cria Vínculo, com textos sem o nome do Escritório', async () => {
    abrir('/admin/usuarios?escritorio_id=esc-a');
    fireEvent.click(await within(await linha('Bob Reis')).findByRole('button', { name: 'Remover vínculo' }));
    const confirmacao = await screen.findByRole('alertdialog');
    expect(confirmacao).toHaveTextContent('Bob Reis (bob) perderá o acesso ao escritório ativo.');
    fireEvent.click(within(confirmacao).getByRole('button', { name: 'Remover' }));

    fireEvent.click(await within(await linha('Bob Reis')).findByRole('button', { name: 'Vincular' }));
    const dialogo = screen.getByRole('dialog', { name: 'Vincular usuário' });
    expect(dialogo).toHaveTextContent('Bob Reis (bob) será vinculado ao escritório ativo.');
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Vincular' }));
    expect(await within(await linha('Bob Reis')).findByText('Assistente')).toBeInTheDocument();
    expect(vinculos.filter((v) => v.user_id === 'bob')).toMatchObject([{ escritorio_id: 'esc-a', role: 'assistente' }]);
  });

  test('Novo Usuário continua criando o Vínculo', async () => {
    abrir('/admin/usuarios?escritorio_id=esc-a');
    await linha('Bob Reis');
    fireEvent.click(screen.getByRole('button', { name: 'Novo Usuário' }));
    const dialogo = within(screen.getByRole('dialog', { name: 'Novo Usuário' }));
    fireEvent.change(dialogo.getByLabelText(/^Login/), { target: { value: 'caio' } });
    fireEvent.change(dialogo.getByLabelText(/^Nome/), { target: { value: 'Caio Novo' } });
    fireEvent.change(dialogo.getByLabelText(/^Papel/), { target: { value: 'assistente' } });
    fireEvent.change(dialogo.getByLabelText(/^Senha/), { target: { value: 'Secreta123!' } });
    expect(dialogo.getByText('O usuário será vinculado ao escritório ativo.')).toBeInTheDocument();
    fireEvent.click(dialogo.getByRole('button', { name: 'Criar' }));

    expect(await screen.findByText('Usuário criado e vinculado ao escritório ativo.')).toBeInTheDocument();
    expect(criados).toMatchObject([{ login: 'caio', escritorio_id: 'esc-a' }]);
  });
});

test('vincular o único usuário da última página de "Sem vínculo" mostra a página anterior', async () => {
  vinculos = [ANA_A];
  outros = Array.from({ length: 20 }, (_, i) => ({ user_id: `u${i}`, login: `u${i}`, nome: `Usuário ${i}`, role: 'assistente', ativo: true }));
  abrir('/admin/escritorios?escritorio_id=esc-a', '/admin/usuarios?vinculo=sem&page=2&escritorio_id=esc-a');
  fireEvent.click(await within(await linha('Usuário 19')).findByRole('button', { name: 'Vincular' }));
  fireEvent.click(within(screen.getByRole('dialog', { name: 'Vincular usuário' })).getByRole('button', { name: 'Vincular' }));

  expect(await linha('Bob Reis')).toBeInTheDocument();
  expect(endereco).toBe('/admin/usuarios?vinculo=sem&escritorio_id=esc-a');
  act(() => navegar(-1));
  expect(endereco).toBe('/admin/escritorios?escritorio_id=esc-a');
});
