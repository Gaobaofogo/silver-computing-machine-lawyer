import { afterEach, expect, test, vi } from 'vitest';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { abrirPublicacoes, json, publicacao, publicacaoItem, servidorFalso } from './publicacoesTestUtils';

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const PAGINA_1 = { limit: '20', offset: '0' };
const servidor = ({ linhas = [publicacaoItem()], temOab = true, total = 1 } = {}) => servidorFalso({
  'GET /publicacoes': () => json({ status: 'listado', publicacoes: linhas, total: linhas.length && total }),
  'GET /publicacoes/pub1': () => json({ status: 'consultado', publicacao: publicacao() }),
  'GET /me': () => json({ sub: 'ana', nome: 'Ana', role: 'advogado', tem_oab_valida: temOab }),
});
type Pedidos = ReturnType<typeof servidorFalso>;
const filtrosPedidos = (pedidos: Pedidos) => pedidos.filter((p) => p.path === '/publicacoes').map((p) => p.params);
const endereco = () => screen.getByTestId('endereco').textContent;
const carregada = () => screen.findByText('Fica a parte intimada…');
const muda = (campo: string, value: string) => fireEvent.change(screen.getByLabelText(campo), { target: { value } });
const chips = () => screen.queryAllByRole('button', { name: /^Remover / }).map((b) => b.getAttribute('aria-label'));

test('sem filtro, a situação mostrada é Pendentes e nada vai no endereço nem na API', async () => {
  const pedidos = servidor();
  abrirPublicacoes();
  await carregada();

  expect(screen.getByLabelText('Situação')).toHaveDisplayValue('Pendentes');
  expect(filtrosPedidos(pedidos)).toEqual([PAGINA_1]);
  expect(chips()).toEqual([]);
});

test.each([
  ['Situação', 'todas', 'situacao', 'Remover Situação: Todas'],
  ['Tipo', 'Edital', 'tipo', 'Remover Tipo: Edital'],
  ['De', '2026-12-01', 'data_de', 'Remover De: 01/12/2026'],
  ['Até', '2026-12-31', 'data_ate', 'Remover Até: 31/12/2026'],
])('%s aplica na hora, volta à página 1 e vira chip', async (campo, valor, parametro, chip) => {
  const pedidos = servidor({ total: 45 });
  abrirPublicacoes('/publicacoes?page=2');
  await carregada();

  muda(campo, valor);

  expect(endereco()).toBe(`/publicacoes?${parametro}=${valor}`);
  await waitFor(() => expect(filtrosPedidos(pedidos).at(-1)).toEqual({ [parametro]: valor, ...PAGINA_1 }));
  expect(chips()).toEqual([chip]);
});

test.each([['Não lidas', 'nao_lidas'], ['Minhas', 'minhas']])('%s liga e desliga', async (campo, parametro) => {
  const pedidos = servidor();
  abrirPublicacoes();
  await carregada();

  fireEvent.click(screen.getByLabelText(campo));

  await waitFor(() => expect(filtrosPedidos(pedidos).at(-1)).toEqual({ [parametro]: 'true', ...PAGINA_1 }));
  expect(screen.getByLabelText(campo)).toBeChecked();
  expect(chips()).toEqual([`Remover ${campo}`]);

  fireEvent.click(screen.getByLabelText(campo));
  expect(endereco()).toBe('/publicacoes');
  expect(screen.getByLabelText(campo)).not.toBeChecked();
});

test('busca e tribunal esperam a pausa da digitação e vão juntos', async () => {
  const pedidos = servidor();
  abrirPublicacoes();
  await carregada();
  vi.useFakeTimers({ shouldAdvanceTime: true });

  for (const texto of ['p', 'penh', 'penhora']) muda('Buscar publicações', texto);
  muda('Tribunal', 'TRT7');
  act(() => { vi.advanceTimersByTime(250); });
  expect(filtrosPedidos(pedidos)).toHaveLength(1);
  act(() => { vi.advanceTimersByTime(50); });

  await waitFor(() => expect(filtrosPedidos(pedidos)).toEqual(
    [PAGINA_1, { busca: 'penhora', tribunal: 'TRT7', ...PAGINA_1 }]));
  expect(chips()).toEqual(['Remover Busca: penhora', 'Remover Tribunal: TRT7']);
});

test('os filtros vêm do endereço; tirar um chip mantém os outros, e limpar volta às pendentes', async () => {
  const pedidos = servidor();
  abrirPublicacoes('/publicacoes?situacao=tratadas&minhas=true&processo_id=p1');
  await carregada();

  expect(filtrosPedidos(pedidos)).toEqual([{ situacao: 'tratadas', minhas: 'true', processo_id: 'p1', ...PAGINA_1 }]);
  expect(screen.getByLabelText('Situação')).toHaveDisplayValue('Tratadas');
  expect(screen.getByLabelText('Minhas')).toBeChecked();
  expect(chips()).toEqual(['Remover Situação: Tratadas', 'Remover Minhas', 'Remover Processo selecionado']);

  fireEvent.click(screen.getByRole('button', { name: 'Remover Minhas' }));
  expect(endereco()).toBe('/publicacoes?situacao=tratadas&processo_id=p1');

  fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }));
  expect(endereco()).toBe('/publicacoes');
  expect(screen.getByLabelText('Situação')).toHaveDisplayValue('Pendentes');
});

test('voltar da página de uma Publicação mantém os filtros', async () => {
  servidor();
  abrirPublicacoes('/publicacoes?situacao=todas&busca=penhora');

  fireEvent.click(await carregada());
  await screen.findByText(/Primeiro parágrafo/);
  fireEvent.click(screen.getByRole('button', { name: 'Voltar do navegador' }));

  await carregada();
  expect(endereco()).toBe('/publicacoes?situacao=todas&busca=penhora');
  expect(screen.getByLabelText('Buscar publicações')).toHaveValue('penhora');
});

test('nada encontrado com filtros não diz que não há pendentes', async () => {
  servidor({ linhas: [] });
  abrirPublicacoes('/publicacoes?tipo=Edital');

  expect(await screen.findByText('Nenhuma publicação encontrada para os filtros informados.')).toBeInTheDocument();
  expect(screen.queryByText('Nenhuma publicação pendente.')).not.toBeInTheDocument();
});

test('"Minhas" de quem não tem OAB explica por que vem vazia', async () => {
  servidor({ linhas: [], temOab: false });
  abrirPublicacoes('/publicacoes?minhas=true');

  expect(await screen.findByText('Você não tem uma OAB válida cadastrada.')).toBeInTheDocument();
  expect(screen.getByText(/Peça a um administrador/)).toBeInTheDocument();
});

test('"Minhas" vazia de quem tem OAB não fala em cadastro', async () => {
  const pedidos = servidor({ linhas: [] });
  abrirPublicacoes('/publicacoes?minhas=true');

  expect(await screen.findByText('Nenhuma publicação encontrada para os filtros informados.')).toBeInTheDocument();
  await waitFor(() => expect(pedidos.map((p) => p.path)).toContain('/me'));
  expect(screen.queryByText('Você não tem uma OAB válida cadastrada.')).not.toBeInTheDocument();
});

test('período invertido diz o que corrigir', async () => {
  servidorFalso({ 'GET /publicacoes': () => json({ detail: [{ msg: 'invalido' }] }, 422) });
  abrirPublicacoes('/publicacoes?data_de=2026-12-28&data_ate=2026-12-01');

  expect(await screen.findByRole('alert')).toHaveTextContent('A data "De" não pode ser posterior à data "Até".');
});
