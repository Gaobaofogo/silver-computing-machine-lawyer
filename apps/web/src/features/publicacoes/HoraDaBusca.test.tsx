/** A hora da busca diária na barra de status, só para o advogado: ver, mudar e saber quando é a próxima. */
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { abrirPublicacoes, buscaStatus, json, servidorFalso, type Pedido } from './publicacoesTestUtils';
import type { BuscaStatus } from './buscaStatus';

// 28/12/2026, 10:00 em São Paulo.
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-28T13:00:00Z') }); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const AS_5: Partial<BuscaStatus> = {
  visao: 'propria', hora_busca: '05:00', proxima_busca_em: '2026-12-29T05:00:00-03:00',
};
const EXTRA_AMANHA: Partial<BuscaStatus> = {
  proxima_busca_em: '2026-12-29T05:00:00-03:00', busca_extra_em: '2026-12-29T05:00:00-03:00',
};
const NA_BARRA = 'Busca diária às 05:00. Próxima: amanhã às 05:00.';

const abrir = (campos: Partial<BuscaStatus> = {}, resposta?: () => Response) => {
  const pedidos: Pedido[] = servidorFalso({
    'GET /publicacoes': () => json({ status: 'listado', publicacoes: [], total: 0 }),
    'GET /publicacoes/busca': () => json({ status: 'ok', busca: buscaStatus({ ...AS_5, ...campos }) }),
    ...(resposta && { 'PUT /publicacoes/busca/hora': resposta }),
  });
  abrirPublicacoes();
  return pedidos;
};

const abrirDialogo = async () => {
  const botao = await screen.findByRole('button', { name: 'Alterar hora' });
  botao.focus();
  fireEvent.click(botao);
  return screen.findByRole('dialog', { name: 'Hora da busca' });
};

const escolher = (dialogo: HTMLElement, hora: string) => {
  fireEvent.change(within(dialogo).getByLabelText(/^Hora/, { selector: 'input' }), { target: { value: hora } });
  fireEvent.click(within(dialogo).getByRole('button', { name: 'Salvar' }));
};

test('mostra a hora e a próxima busca', async () => {
  abrir();
  expect(await screen.findByText(NA_BARRA)).toBeInTheDocument();
});

test('com uma busca extra à frente, diz que a próxima é ela', async () => {
  abrir({ ...EXTRA_AMANHA, hora_busca: '23:59' });
  expect(await screen.findByText('Busca diária às 23:59. Próxima: amanhã às 05:00 (busca extra).')).toBeInTheDocument();
});

test.each(['sem_oab', 'desligada'] as const)('%s: mostra só a hora, que ainda pode mudar', async (estado) => {
  abrir({ estado, atualizado_em: null, proxima_busca_em: null });
  expect(await screen.findByText('Busca diária às 05:00.')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Alterar hora' })).toBeEnabled();
});

test('o assistente não vê hora nem botão', async () => {
  abrir({ visao: 'escritorio', hora_busca: null, proxima_busca_em: null });
  await screen.findByText(/^Atualizado hoje/);
  expect(screen.queryByText(/Busca diária/)).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Alterar hora' })).not.toBeInTheDocument();
});

test('o diálogo abre com o foco no campo, a hora atual e a explicação', async () => {
  abrir();
  const dialogo = await abrirDialogo();

  const campo = within(dialogo).getByLabelText(/^Hora/, { selector: 'input' });
  expect(campo).toHaveValue('05:00');
  expect(campo).toHaveAttribute('type', 'time');
  expect(campo).toHaveFocus();
  expect(campo).toHaveAccessibleDescription(
    'Entre 03:00 e 23:59, no horário de Brasília. Vale para todas as suas OABs, em todos os seus escritórios. '
    + 'A busca começa nesta hora; os resultados podem levar alguns minutos. '
    + 'Se a busca de hoje já foi feita, a nova hora vale a partir de amanhã. Se ainda não foi e a hora já passou, '
    + 'a busca começa agora. Se o intervalo entre as buscas passar de 24 horas, fazemos uma busca extra antes da nova hora.');
});

test('Escape fecha sem salvar e devolve o foco ao botão', async () => {
  const pedidos = abrir();
  const dialogo = await abrirDialogo();

  fireEvent.keyDown(dialogo, { key: 'Escape' });

  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(screen.getByRole('button', { name: 'Alterar hora' })).toHaveFocus();
  expect(pedidos.filter((p) => p.method === 'PUT')).toEqual([]);
});

test.each<[string, Partial<BuscaStatus>, string, string]>([
  ['hoje', { proxima_busca_em: '2026-12-28T14:00:00-03:00' },
    'Hora alterada. Próxima busca: hoje às 14:00.', 'Busca diária às 14:00. Próxima: hoje às 14:00.'],
  ['amanhã', { proxima_busca_em: '2026-12-29T14:00:00-03:00' },
    'Hora alterada. Próxima busca: amanhã às 14:00.', 'Busca diária às 14:00. Próxima: amanhã às 14:00.'],
  ['extra amanhã', EXTRA_AMANHA,
    'Hora alterada. Haverá uma busca extra amanhã às 05:00; depois, todo dia às 14:00.',
    'Busca diária às 14:00. Próxima: amanhã às 05:00 (busca extra).'],
  ['extra amanhã, com outra busca em curso', { ...EXTRA_AMANHA, busca_em_curso: true },
    'Hora alterada. Haverá uma busca extra amanhã às 05:00; depois, todo dia às 14:00.',
    'Busca diária às 14:00. Próxima: amanhã às 05:00 (busca extra).'],
  ['extra agora', { proxima_busca_em: '2026-12-28T14:00:00-03:00', busca_em_curso: true },
    'Hora alterada. Buscando agora; a próxima será hoje às 14:00.', 'Busca diária às 14:00. Próxima: hoje às 14:00.'],
  ['sem próxima', { estado: 'desligada', proxima_busca_em: null }, 'Hora alterada.', 'Busca diária às 14:00.'],
])('salva, diz quando é a próxima (%s) e atualiza a barra', async (_, depois, aviso, barra) => {
  const pedidos = abrir({}, () => json({
    status: 'ok', busca: buscaStatus({ ...AS_5, hora_busca: '14:00', ...depois }) }));

  escolher(await abrirDialogo(), '14:00');

  expect(await screen.findByText(aviso)).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.getByText(barra)).toBeInTheDocument();
  await waitFor(() => expect(screen.getByRole('button', { name: 'Alterar hora' })).toHaveFocus());
  const [put] = pedidos.filter((p) => p.method === 'PUT');
  expect(JSON.parse(String(put.init?.body))).toEqual({ hora: '14:00' });
});

test('a hora já passou: diz que busca agora, acompanha até o fim e atualiza a lista', async () => {
  vi.useRealTimers();
  vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date('2026-12-28T13:00:00Z') });
  let agora: Partial<BuscaStatus> = { ...AS_5, hora_busca: '14:00', proxima_busca_em: '2026-12-28T14:00:00-03:00' };
  const status = () => json({ status: 'ok', busca: buscaStatus(agora) });
  const pedidos = servidorFalso({
    'GET /publicacoes': () => json({ status: 'listado', publicacoes: [], total: 0 }),
    'GET /publicacoes/busca': status,
    'PUT /publicacoes/busca/hora': () => {
      agora = { ...AS_5, estado: 'buscando', busca_em_curso: true };
      return status();
    },
  });
  const listas = () => pedidos.filter(({ path }) => path === '/publicacoes').length;
  abrirPublicacoes();

  escolher(await abrirDialogo(), '05:00');

  expect(await screen.findByText('Hora alterada. Buscando agora; a próxima será amanhã às 05:00.')).toBeInTheDocument();
  expect(screen.getByText(/^Buscando suas publicações…/)).toBeInTheDocument();
  expect(screen.getByText(NA_BARRA)).toBeInTheDocument();
  const antes = listas();

  agora = { ...AS_5, atualizado_em: '2026-12-28T10:01:00-03:00' };
  await act(() => vi.advanceTimersByTimeAsync(5_000));

  expect(await screen.findByText('Suas publicações: atualizadas hoje às 10:01.')).toBeInTheDocument();
  await waitFor(() => expect(listas()).toBe(antes + 1));
});

test.each<[Response, string]>([
  [json({ detail: 'Escolha uma hora entre 03:00 e 23:59. Antes das 03:00, …' }, 422),
    'Escolha uma hora entre 03:00 e 23:59. Antes das 03:00, …'],
  [json({}, 500), 'Erro ao alterar a hora da busca.'],
])('recusada: mostra o motivo no campo e não fecha', async (resposta, motivo) => {
  abrir({}, () => resposta);
  const dialogo = await abrirDialogo();

  escolher(dialogo, '01:00');

  expect(await within(dialogo).findByRole('alert')).toHaveTextContent(motivo);
  const campo = within(dialogo).getByLabelText(/^Hora/, { selector: 'input' });
  expect(campo).toHaveValue('01:00');
  expect(campo).toHaveAttribute('aria-invalid', 'true');
  expect(campo).toHaveAccessibleDescription(expect.stringContaining(motivo));
  await waitFor(() => expect(campo).toHaveFocus());
});

test('vazia: avisa sem chamar a API', async () => {
  const pedidos = abrir();
  const dialogo = await abrirDialogo();
  escolher(dialogo, '');
  expect(await within(dialogo).findByRole('alert')).toHaveTextContent('Hora: campo obrigatório.');
  expect(pedidos.filter((p) => p.method === 'PUT')).toEqual([]);
});
