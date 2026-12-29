import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AdminUsuarios } from './AdminUsuarios';
import type { UserOut } from './useUsers';
import { ToastProvider } from '../../ui/Toast';
import { ConfirmProvider } from '../../ui/useConfirm';
import { useCurrentOffice } from '../../contexts/OfficeContext';

vi.mock('../../contexts/OfficeContext', () => ({ useCurrentOffice: vi.fn() }));

const AVISO = 'Processos encontrados só pela OAB desta pessoa deixarão de receber publicações.';

const okJson = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });

const user = (id: string, nome: string, campos: Partial<UserOut> = {}): UserOut => ({
  user_id: id, login: id, nome, role: 'advogado', ativo: true, oab_numero: null, oab_uf: null, oabs_suplementares: [], ...campos,
});

let users: UserOut[];
/** Resposta do PUT no lugar da que grava. */
let recusa: Response | null;

beforeEach(() => {
  recusa = null;
  users = [
    user('ana', 'Ana Teste', { oab_numero: '7.984', oab_uf: 'CE', oabs_suplementares: [{ numero: '678-A', uf: 'RN' }] }),
    user('bia', 'Bia Teste', { role: 'assistente' }),
    user('caio', 'Caio Teste', { role: 'assistente', oabs_suplementares: [{ numero: '55', uf: 'SP' }] }),
  ];
  const office = { escritorio_id: 'esc-a', razao_social: 'A Ltda', nome_fantasia: 'Escritório A', cnpj: '12.345.678/0001-12' };
  vi.mocked(useCurrentOffice).mockReturnValue({
    offices: [office], currentOffice: office, currentVinculo: { vinculo_id: 'vin-ana', user_id: 'ana', escritorio_id: 'esc-a', role: 'advogado' }, loading: false, error: null,
    switching: false, setCurrentOffice: () => {}, refresh: async () => {},
  });
  global.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const { pathname } = new URL(String(input), 'http://localhost');
    const method = init?.method ?? 'GET';
    if (pathname === '/users') return okJson({ users });
    if (pathname === '/vinculos/escritorio/esc-a') {
      return okJson({ vinculos: users.map((u) => ({
        vinculo_id: `vin-${u.user_id}`, user_id: u.user_id, escritorio_id: 'esc-a', role: u.role, created_at: null })) });
    }
    const oabs = /^\/users\/(.+)\/oabs$/.exec(pathname);
    if (oabs && method === 'PUT') {
      if (recusa) return recusa;
      users = users.map((u) => (u.user_id === oabs[1] ? { ...u, ...JSON.parse(String(init?.body)) } : u));
      return okJson(users.find((u) => u.user_id === oabs[1]));
    }
    return okJson({});
  }) as typeof fetch;
});

const renderIt = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <ToastProvider><ConfirmProvider><MemoryRouter><AdminUsuarios /></MemoryRouter></ConfirmProvider></ToastProvider>
  </QueryClientProvider>,
);

const enviados = (method: string) => vi.mocked(global.fetch).mock.calls
  .filter(([, init]) => init?.method === method)
  .map(([url, init]) => ({ url: String(url), body: init?.body ? JSON.parse(String(init.body)) : undefined }));

const botao = async (nome: string, acao: string) => {
  const linha = (await screen.findByText(nome)).closest('tr') as HTMLElement;
  return within(linha).findByRole('button', { name: acao });
};

const abrir = async (nome: string) => {
  fireEvent.click(await botao(nome, 'OABs'));
  return within(await screen.findByRole('dialog', { name: `OABs de ${nome}` }));
};

const digita = (campo: HTMLElement, value: string) => fireEvent.change(campo, { target: { value } });

test('corrige a principal, acrescenta e remove suplementares e recarrega a lista', async () => {
  renderIt();
  let dlg = await abrir('Ana Teste');
  expect(dlg.getByLabelText('Número da OAB principal')).toHaveValue('7.984');
  expect(dlg.getByLabelText('UF da OAB principal')).toHaveValue('CE');
  expect(dlg.getByLabelText(/^Número da OAB suplementar 1/)).toHaveValue('678-A');

  digita(dlg.getByLabelText('Número da OAB principal'), '7.985');
  fireEvent.click(dlg.getByRole('button', { name: 'Adicionar OAB' }));
  expect(dlg.getByLabelText(/^Número da OAB suplementar 2/)).toHaveFocus();
  digita(dlg.getByLabelText(/^Número da OAB suplementar 2/), '99');
  digita(dlg.getByLabelText(/^UF da OAB suplementar 2/), 'SP');
  fireEvent.click(dlg.getByRole('button', { name: 'Remover a OAB suplementar 1' }));
  expect(dlg.getByRole('button', { name: 'Adicionar OAB' })).toHaveFocus();
  fireEvent.submit(dlg.getByRole('form', { name: 'OABs de Ana Teste' }));

  expect(await screen.findByText('OABs atualizadas.')).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(enviados('PUT')).toEqual([{
    url: '/users/ana/oabs',
    body: { oab_numero: '7.985', oab_uf: 'CE', oabs_suplementares: [{ numero: '99', uf: 'SP' }] },
  }]);
  await waitFor(async () => {
    dlg = await abrir('Ana Teste');
    expect(dlg.getByLabelText('Número da OAB principal')).toHaveValue('7.985');
  });
});

test('"Tornar principal" troca a suplementar com a principal', async () => {
  renderIt();
  const dlg = await abrir('Ana Teste');

  fireEvent.click(dlg.getByRole('button', { name: 'Tornar principal a OAB suplementar 1' }));
  fireEvent.click(dlg.getByRole('button', { name: 'Salvar' }));

  await waitFor(() => expect(enviados('PUT')[0]?.body).toEqual({
    oab_numero: '678-A', oab_uf: 'RN', oabs_suplementares: [{ numero: '7.984', uf: 'CE' }],
  }));
});

test('sem principal, a suplementar promovida sai da lista', async () => {
  renderIt();
  const dlg = await abrir('Caio Teste');

  fireEvent.click(dlg.getByRole('button', { name: 'Tornar principal a OAB suplementar 1' }));
  fireEvent.click(dlg.getByRole('button', { name: 'Salvar' }));

  await waitFor(() => expect(enviados('PUT')[0]?.body).toEqual({ oab_numero: '55', oab_uf: 'SP', oabs_suplementares: [] }));
});

test('apagar a principal envia nenhuma, e a recusa da API aparece no diálogo', async () => {
  recusa = okJson({ detail: 'OAB principal obrigatória para usuário com vínculo de advogado' }, 409);
  renderIt();
  const dlg = await abrir('Ana Teste');
  digita(dlg.getByLabelText('Número da OAB principal'), ' ');
  digita(dlg.getByLabelText('UF da OAB principal'), '');
  fireEvent.click(dlg.getByRole('button', { name: 'Salvar' }));

  expect(await dlg.findByRole('alert')).toHaveTextContent('OAB principal obrigatória para usuário com vínculo de advogado');
  expect(enviados('PUT')[0].body).toMatchObject({ oab_numero: null, oab_uf: null });
});

test.each([
  ['12x45', 'CE', 'Número da OAB inválido. Use só dígitos e, se houver, a letra no fim (ex.: 12345 ou 12345-A).'],
  ['000', 'CE', 'Número da OAB inválido. Use só dígitos e, se houver, a letra no fim (ex.: 12345 ou 12345-A).'],
  ['', 'CE', 'Informe o número da OAB.'],
  ['12345', '', 'Selecione a UF da OAB.'],
])('principal %j/%j é barrada no campo e não é enviada', async (numero, uf, erro) => {
  renderIt();
  const dlg = await abrir('Ana Teste');
  digita(dlg.getByLabelText('Número da OAB principal'), numero);
  digita(dlg.getByLabelText('UF da OAB principal'), uf);
  fireEvent.click(dlg.getByRole('button', { name: 'Salvar' }));

  expect(await dlg.findByText(erro)).toBeInTheDocument();
  expect(enviados('PUT')).toEqual([]);
});

test('suplementar em branco é barrada', async () => {
  renderIt();
  const dlg = await abrir('Bia Teste');
  fireEvent.click(dlg.getByRole('button', { name: 'Adicionar OAB' }));
  fireEvent.click(dlg.getByRole('button', { name: 'Salvar' }));

  expect(await dlg.findByText('Número da OAB suplementar 1: campo obrigatório.')).toBeInTheDocument();
  expect(dlg.getByText('UF da OAB suplementar 1: campo obrigatório.')).toBeInTheDocument();
  expect(enviados('PUT')).toEqual([]);
});

test('Escape fecha sem enviar', async () => {
  renderIt();
  await abrir('Ana Teste');
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' });

  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(enviados('PUT')).toEqual([]);
});

test.each([['Ana Teste', true], ['Bia Teste', false], ['Caio Teste', true]])(
  'remover o vínculo de %s: o aviso de publicações aparece só para quem tem OAB', async (nome, avisa) => {
    renderIt();
    fireEvent.click(await botao(nome, 'Remover vínculo'));
    const dlg = await screen.findByRole('alertdialog', { name: 'Remover vínculo?' });

    expect(dlg.textContent?.includes(AVISO)).toBe(avisa);
  });

test('desativar quem tem OAB pede confirmação com o aviso; cancelar não desativa', async () => {
  renderIt();
  fireEvent.click(await botao('Ana Teste', 'Desativar'));
  let dlg = await screen.findByRole('alertdialog', { name: 'Desativar usuário?' });
  expect(dlg).toHaveTextContent(AVISO);
  fireEvent.click(within(dlg).getByRole('button', { name: 'Cancelar' }));
  await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
  expect(enviados('PATCH')).toEqual([]);

  fireEvent.click(await botao('Ana Teste', 'Desativar'));
  dlg = await screen.findByRole('alertdialog', { name: 'Desativar usuário?' });
  fireEvent.click(within(dlg).getByRole('button', { name: 'Desativar' }));
  await waitFor(() => expect(enviados('PATCH').map((p) => p.url)).toEqual(['/users/ana/desativar']));
});

test('desativar quem não tem OAB continua imediato', async () => {
  renderIt();
  fireEvent.click(await botao('Bia Teste', 'Desativar'));

  await waitFor(() => expect(enviados('PATCH').map((p) => p.url)).toEqual(['/users/bia/desativar']));
  expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
});
