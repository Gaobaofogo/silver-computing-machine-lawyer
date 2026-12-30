/** "Buscar agora" na barra de status, só para o advogado: pedir, acompanhar até terminar e saber quando dá para pedir de novo. */
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { abrirPublicacoes, buscaStatus, json, publicacaoItem, servidorFalso, type Pedido } from './publicacoesTestUtils';
import type { BuscaStatus } from './buscaStatus';

// 28/12/2026, 14:32 em São Paulo.
beforeEach(() => { vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date('2026-12-28T17:32:00Z') }); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const LIVRE_EM = '2026-12-28T17:47:00+00:00';
const CORRENDO: Partial<BuscaStatus> = { estado: 'buscando', busca_em_curso: true, buscar_agora_em: LIVRE_EM };

/** Servidor com o status e a lista que o teste troca; `POST` muda o status para `depoisDoPedido`. */
const abrir = (inicial: Partial<BuscaStatus> = {}, resposta: () => Response = () => json({ status: 'pedida' }, 202)) => {
  const servidor = { busca: inicial, depoisDoPedido: CORRENDO, tipo: 'Intimação', pedidos: [] as Pedido[] };
  servidor.pedidos = servidorFalso({
    'GET /publicacoes': () => json({ status: 'listado', publicacoes: [publicacaoItem({ tipo: servidor.tipo })], total: 1 }),
    'GET /publicacoes/busca': () => json({ status: 'ok', busca: buscaStatus({ visao: 'propria', ...servidor.busca }) }),
    'POST /publicacoes/busca': () => {
      servidor.busca = servidor.depoisDoPedido;
      return resposta();
    },
  });
  abrirPublicacoes();
  return servidor;
};

const botao = () => screen.getByRole('button', { name: 'Buscar agora' });
const pronto = () => waitFor(() => expect(botao()).toBeEnabled());
const passam = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const consultas = (pedidos: Pedido[]) =>
  pedidos.filter((p) => p.method === 'GET' && p.path === '/publicacoes/busca').length;

test('pede a busca, acompanha até terminar e atualiza o status e a lista', async () => {
  const servidor = abrir();
  await screen.findByRole('cell', { name: 'Intimação' });
  await pronto();

  fireEvent.click(botao());

  expect(await screen.findByText(/Buscando suas publicações…/)).toBeInTheDocument();
  expect(botao()).toBeDisabled();
  expect(screen.getByText('Disponível de novo hoje às 14:47.')).toBeInTheDocument();
  expect(servidor.pedidos.filter((p) => p.method === 'POST').map((p) => p.path)).toEqual(['/publicacoes/busca']);

  servidor.busca = { atualizado_em: '2026-12-28T17:33:00+00:00', buscar_agora_em: LIVRE_EM };
  servidor.tipo = 'Edital';
  await passam(5_000);

  expect(await screen.findByText('Suas publicações: atualizadas hoje às 14:33.')).toBeInTheDocument();
  expect(await screen.findByRole('cell', { name: 'Edital' })).toBeInTheDocument();
});

test('o assistente não vê o botão, nem antes de o status chegar', async () => {
  abrir({ visao: 'escritorio' });
  expect(screen.queryByRole('button', { name: 'Buscar agora' })).not.toBeInTheDocument();
  expect(await screen.findByText(/^Atualizado hoje/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Buscar agora' })).not.toBeInTheDocument();
});

test('só consulta o status de tempos em tempos enquanto há busca em curso', async () => {
  const servidor = abrir(CORRENDO);
  await screen.findByText(/Buscando suas publicações…/);
  const antes = consultas(servidor.pedidos);
  await passam(10_000);
  expect(consultas(servidor.pedidos)).toBeGreaterThan(antes);

  servidor.busca = {};
  await passam(5_000);
  await screen.findByText(/atualizadas hoje/);
  const depois = consultas(servidor.pedidos);
  await passam(60_000);
  expect(consultas(servidor.pedidos)).toBe(depois);
});

test('se a busca falha, avisa e para de consultar', async () => {
  const servidor = abrir(CORRENDO);
  await screen.findByText(/Buscando suas publicações…/);

  servidor.busca = { estado: 'buscando', falhou: true, buscar_agora_em: LIVRE_EM };
  await passam(5_000);

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'A última busca das suas publicações falhou. O sistema vai tentar de novo em até 30 minutos. Última atualização: hoje às 05:06. Confira no DJEN.');
  expect(screen.queryByText(/Buscando suas publicações/)).not.toBeInTheDocument();
  const depois = consultas(servidor.pedidos);
  await passam(60_000);
  expect(consultas(servidor.pedidos)).toBe(depois);
});

const ATRASADA: Partial<BuscaStatus> = { estado: 'atrasada', atualizado_em: null, desde: '2026-12-27T08:06:00+00:00' };

test('atrasada: mostra a busca em curso e depois a falha, sem esconder o atraso', async () => {
  const servidor = abrir({ ...ATRASADA, busca_em_curso: true });
  expect(await screen.findByRole('alert')).toHaveTextContent(/desde 27\/12\..*Buscando suas publicações…/);

  servidor.busca = { ...ATRASADA, falhou: true };
  await passam(5_000);

  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/desde 27\/12\..*A última busca das suas publicações falhou\./));
});

test('o botão volta sozinho quando passa o intervalo, sem consultar o status', async () => {
  const servidor = abrir({ buscar_agora_em: LIVRE_EM });
  await screen.findByText('Disponível de novo hoje às 14:47.');
  expect(botao()).toBeDisabled();
  const antes = consultas(servidor.pedidos);

  await passam(15 * 60_000 + 1_000);

  expect(botao()).toBeEnabled();
  expect(screen.queryByText(/Disponível de novo/)).not.toBeInTheDocument();
  expect(consultas(servidor.pedidos)).toBe(antes);
});

test.each(['sem_oab', 'desligada'] as const)('%s: o botão fica desabilitado', async (estado) => {
  abrir({ estado, atualizado_em: null });
  await screen.findByRole('alert');
  expect(botao()).toBeDisabled();
});

test('pedido recusado: mostra o motivo e atualiza o status', async () => {
  const detail = 'Uma busca já foi pedida há pouco. Aguarde 12 minutos para pedir outra.';
  const servidor = abrir({}, () => json({ detail }, 429));
  servidor.depoisDoPedido = { buscar_agora_em: LIVRE_EM }; // pedida antes em outra aba ou outro Escritório
  await pronto();

  fireEvent.click(botao());

  expect(await screen.findByText(detail)).toBeInTheDocument();
  await waitFor(() => expect(botao()).toBeDisabled());
  expect(screen.getByText('Disponível de novo hoje às 14:47.')).toBeInTheDocument();
});

test('falha sem motivo do servidor: mensagem própria e dá para tentar de novo', async () => {
  const servidor = abrir({}, () => json({}, 500));
  servidor.depoisDoPedido = {};
  await pronto();

  fireEvent.click(botao());

  expect(await screen.findByText('Erro ao pedir a busca de publicações.')).toBeInTheDocument();
  await pronto();
});
