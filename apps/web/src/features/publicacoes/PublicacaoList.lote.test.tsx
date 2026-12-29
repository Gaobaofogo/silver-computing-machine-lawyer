import { afterEach, expect, test, vi } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { abrirPublicacoes, json, publicacaoItem, servidorFalso, type Pedido } from './publicacoesTestUtils';
import type { PublicacaoItem } from './publicacaoData';

afterEach(() => { vi.unstubAllGlobals(); });

const LOTE = 'POST /publicacoes/tratar-em-lote';
const PAGINA = 'Selecionar todas as linhas da página';
const item = (n: number, campos: Partial<PublicacaoItem> = {}) => publicacaoItem({
  publicacao_id: `pub${n}`, trecho: `Texto ${n}`, numero_processo: `000000${n}-00.2026.5.07.0001`, ...campos,
});

const servidor = (
  linhas: PublicacaoItem[], total = linhas.length,
  lote: () => Response = () => json({ status: 'tratadas', alteradas: 2 }),
) => servidorFalso({
  'GET /publicacoes': () => json({ status: 'listado', publicacoes: linhas, total }),
  [LOTE]: lote,
});

const caixaDe = (n: number) => screen.getByRole('checkbox', { name: new RegExp(`Selecionar .*000000${n}-`) });
const abre = async (url?: string) => {
  abrirPublicacoes(url);
  await screen.findByText('Texto 1');
};
const clica = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const marcaPagina = () => fireEvent.click(screen.getByRole('checkbox', { name: PAGINA }));
const dialogo = () => screen.findByRole('alertdialog');
const confirma = async () => fireEvent.click(
  within(await dialogo()).getByRole('button', { name: 'Marcar como tratadas' }));
const lotes = (pedidos: Pedido[]) => pedidos.filter((p) => p.method === 'POST')
  .map((p) => JSON.parse(String(p.init?.body)));
const listagens = (pedidos: Pedido[]) => pedidos.filter((p) => p.method === 'GET').length;

test('marca as escolhidas depois de confirmar o número, e a lista se atualiza', async () => {
  const pedidos = servidor([item(1), item(2), item(3)]);
  await abre();
  fireEvent.click(caixaDe(1));
  fireEvent.click(caixaDe(3));
  expect(screen.getByText('2 publicações selecionadas')).toBeInTheDocument();
  expect(screen.getByTestId('endereco')).toHaveTextContent(/^\/publicacoes$/);

  clica('Marcar como tratadas');
  expect(await dialogo()).toHaveAccessibleName('Marcar 2 publicações como tratadas?');
  expect(lotes(pedidos)).toEqual([]);
  await confirma();

  expect(await screen.findByText('2 publicações marcadas como tratadas.')).toBeInTheDocument();
  expect(lotes(pedidos)).toEqual([{ ids: ['pub1', 'pub3'] }]);
  await waitFor(() => expect(listagens(pedidos)).toBe(2));
  expect(caixaDe(1)).not.toBeChecked();
});

test('cancelar não muda nada e mantém a seleção', async () => {
  const pedidos = servidor([item(1)]);
  await abre();
  fireEvent.click(caixaDe(1));
  clica('Marcar como tratadas');
  const caixa = await dialogo();
  expect(caixa).toHaveAccessibleName('Marcar 1 publicação como tratada?');
  fireEvent.click(within(caixa).getByRole('button', { name: 'Cancelar' }));

  await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
  expect(lotes(pedidos)).toEqual([]);
  expect(caixaDe(1)).toBeChecked();
});

test('com a página inteira marcada, dá para escolher todas as filtradas', async () => {
  const pedidos = servidor([item(1), item(2)], 45);
  await abre('/publicacoes?tipo=Edital&minhas=true');
  fireEvent.click(caixaDe(1));
  expect(screen.queryByRole('button', { name: /Selecionar todas as/ })).not.toBeInTheDocument();
  fireEvent.click(caixaDe(2));

  clica('Selecionar todas as 45 filtradas');
  expect(screen.getByText('45 publicações selecionadas')).toBeInTheDocument();
  clica('Marcar como tratadas');
  expect(await dialogo()).toHaveAccessibleName('Marcar 45 publicações como tratadas?');
  await confirma();

  await waitFor(() => expect(lotes(pedidos)).toEqual([{ filtros: { tipo: 'Edital', minhas: 'true' }, total: 45 }]));
});

test('desmarcar uma linha depois de escolher todas volta para as da página', async () => {
  servidor([item(1), item(2)], 45);
  await abre();
  marcaPagina();
  clica('Selecionar todas as 45 filtradas');
  fireEvent.click(caixaDe(1));

  expect(screen.getByText('1 publicação selecionada')).toBeInTheDocument();
});

test('sem outras páginas, não oferece todas as filtradas', async () => {
  servidor([item(1), item(2)]);
  await abre();
  marcaPagina();

  expect(screen.getByText('2 publicações selecionadas')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Selecionar todas as/ })).not.toBeInTheDocument();
});

test('as já tratadas não entram no número nem no pedido', async () => {
  const pedidos = servidor([item(1), item(2, { tratada_em: '2026-12-20T12:00:00+00:00' })]);
  await abre('/publicacoes?situacao=todas');
  fireEvent.click(caixaDe(2));
  expect(screen.getByRole('button', { name: 'Marcar como tratadas' })).toBeDisabled();
  fireEvent.click(caixaDe(1));
  clica('Marcar como tratadas');

  expect(await dialogo()).toHaveAccessibleName('Marcar 1 publicação como tratada?');
  expect(await dialogo()).toHaveTextContent('As que já estão tratadas não mudam.');
  await confirma();
  await waitFor(() => expect(lotes(pedidos)).toEqual([{ ids: ['pub1'] }]));
});

test.each(['todas', 'canceladas'])('todas as filtradas com situação "%s" diz "até"', async (situacao) => {
  servidor([item(1)], 45);
  await abre(`/publicacoes?situacao=${situacao}`);
  marcaPagina();
  clica('Selecionar todas as 45 filtradas');
  clica('Marcar como tratadas');

  expect(await dialogo()).toHaveAccessibleName('Marcar até 45 publicações como tratadas?');
  expect(await dialogo()).toHaveTextContent('As que já estão tratadas não mudam.');
});

test('na lista das tratadas não há seleção', async () => {
  servidor([item(1, { tratada_em: '2026-12-20T12:00:00+00:00' })]);
  await abre('/publicacoes?situacao=tratadas');

  expect(screen.queryByRole('checkbox', { name: /Selecionar/ })).not.toBeInTheDocument();
  expect(screen.queryByRole('group', { name: 'Ações em lote' })).not.toBeInTheDocument();
});

test('mudar a página ou os filtros desfaz a seleção, e voltar não a traz de novo', async () => {
  servidor([item(1), item(2)], 45);
  await abre();
  marcaPagina();
  clica('Próxima página');
  await waitFor(() => expect(caixaDe(1)).toBeEnabled());
  expect(caixaDe(1)).not.toBeChecked();
  clica('Página anterior');
  await waitFor(() => expect(caixaDe(1)).toBeEnabled());
  expect(caixaDe(1)).not.toBeChecked();

  marcaPagina();
  clica('Selecionar todas as 45 filtradas');
  fireEvent.change(screen.getByLabelText('Tipo'), { target: { value: 'Edital' } });
  await waitFor(() => expect(caixaDe(1)).toBeEnabled());
  expect(caixaDe(1)).not.toBeChecked();
  expect(screen.queryByRole('button', { name: 'Marcar como tratadas' })).not.toBeInTheDocument();
});

test('enquanto a página nova não chega, não dá para marcar as linhas antigas', async () => {
  servidor([item(1)], 45);
  await abre();
  const responde = globalThis.fetch;
  let libera = () => {};
  const espera = new Promise<void>((r) => { libera = r; });
  vi.stubGlobal('fetch', async (...args: Parameters<typeof fetch>) => { await espera; return responde(...args); });
  clica('Próxima página');

  expect(caixaDe(1)).toBeDisabled();
  await act(async () => libera());
  await waitFor(() => expect(caixaDe(1)).toBeEnabled());
});

test.each([
  [409, 'a lista mudou; confira e tente de novo', 'A lista mudou; confira e tente de novo.'],
  [404, 'publicacao nao encontrada', /Uma das publicações não existe mais/],
])('com %i avisa, desfaz a seleção e mostra a lista atual', async (status, detail, aviso) => {
  const pedidos = servidor([item(1)], 1, () => json({ detail }, status));
  await abre();
  marcaPagina();
  clica('Marcar como tratadas');
  await confirma();

  expect(await screen.findByText(aviso)).toBeInTheDocument();
  await waitFor(() => expect(listagens(pedidos)).toBe(2));
  expect(caixaDe(1)).not.toBeChecked();
});

test('outra falha avisa e mantém a seleção para tentar de novo', async () => {
  servidor([item(1)], 1, () => json({}, 500));
  await abre();
  marcaPagina();
  clica('Marcar como tratadas');
  await confirma();

  expect(await screen.findByText('Erro ao marcar as publicações como tratadas.')).toBeInTheDocument();
  expect(caixaDe(1)).toBeChecked();
});

test('o aviso diz quantas mudaram de verdade', async () => {
  servidor([item(1), item(2)], 2, () => json({ status: 'tratadas', alteradas: 1 }));
  await abre();
  marcaPagina();
  clica('Marcar como tratadas');
  await confirma();

  expect(await screen.findByText('1 publicação marcada como tratada.')).toBeInTheDocument();
});
