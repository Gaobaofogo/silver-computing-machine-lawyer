import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { abrirPublicacoes, buscaStatus, json, servidorFalso } from './publicacoesTestUtils';
import type { BuscaStatus } from './buscaStatus';

// 28/12/2026, 09:00 em São Paulo.
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-28T12:00:00Z') }); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const abrirCom = (campos: Partial<BuscaStatus>) => {
  servidorFalso({
    'GET /publicacoes': () => json({ status: 'listado', publicacoes: [], total: 0 }),
    'GET /publicacoes/busca': () => json({ status: 'ok', busca: buscaStatus(campos) }),
  });
  abrirPublicacoes();
};

const SEM_HORA = { atualizado_em: null };

test.each([
  ['2026-12-28T08:06:00+00:00', 'Atualizado hoje às 05:06.'],
  ['2026-12-27T08:06:00+00:00', 'Atualizado ontem às 05:06.'],
  // 01:30 UTC do dia 28 ainda é dia 27 em São Paulo.
  ['2026-12-28T01:30:00+00:00', 'Atualizado ontem às 22:30.'],
])('em dia: diz quando foi a última busca (%s)', async (atualizado_em, texto) => {
  abrirCom({ estado: 'em_dia', atualizado_em });

  expect((await screen.findByText(texto)).closest('[role="status"]')).toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

test('buscando: avisa e mostra a última atualização, se houve', async () => {
  abrirCom({ estado: 'buscando' });

  expect((await screen.findByText(/Buscando publicações/)).closest('[role="status"]'))
    .toHaveTextContent('Buscando publicações… Última atualização: hoje às 05:06.');
});

test('buscando pela primeira vez: não inventa uma última atualização', async () => {
  abrirCom({ estado: 'buscando', ...SEM_HORA });

  expect(await screen.findByText(/Buscando publicações/)).not.toHaveTextContent('Última atualização');
});

test('atrasada: alerta com a data e o link para o DJEN', async () => {
  abrirCom({ estado: 'atrasada', ...SEM_HORA, desde: '2026-12-27T08:06:00+00:00' });

  const alerta = await screen.findByRole('alert');
  expect(alerta).toHaveTextContent('Não foi possível buscar publicações desde 27/12. Confira no DJEN.');
  expect(alerta).not.toHaveTextContent('OABs afetadas');
  const link = within(alerta).getByRole('link', { name: 'Confira no DJEN' });
  expect(link).toHaveAttribute('href', 'https://comunica.pje.jus.br/');
  expect(link).toHaveAttribute('target', '_blank');
  expect(link).toHaveAttribute('rel', 'noopener noreferrer');
});

test('atrasada desde outro ano: a data traz o ano', async () => {
  abrirCom({ estado: 'atrasada', ...SEM_HORA, desde: '2025-12-27T08:06:00+00:00' });

  expect(await screen.findByRole('alert')).toHaveTextContent('desde 27/12/2025.');
});

test('atrasada só para algumas OABs: diz de quem são', async () => {
  abrirCom({
    estado: 'atrasada', ...SEM_HORA, desde: '2026-12-27T08:06:00+00:00',
    advogados_afetados: [{ nome: 'Ana Teste', oab: '12345/CE' }, { nome: 'Bia Teste', oab: '678-A/RN' }],
  });

  expect(await screen.findByRole('alert'))
    .toHaveTextContent('OABs afetadas: Ana Teste (12345/CE), Bia Teste (678-A/RN).');
});

test('OAB inválida é alertada mesmo com as outras em dia', async () => {
  abrirCom({ estado: 'em_dia', oabs_invalidas: [{ nome: 'Rui Teste', oab: '12x45/CE' }] });

  const alerta = await screen.findByRole('alert');
  expect(alerta).toHaveTextContent('Atualizado hoje às 05:06.');
  expect(alerta).toHaveTextContent('OAB inválida, fora da busca: Rui Teste (12x45/CE).');
});

test.each([
  ['sem_oab', 'nenhum advogado do escritório tem uma OAB válida cadastrada'],
  ['desligada', 'A busca de publicações está desligada nesta instalação'],
] as const)('%s: alerta com texto próprio e o link para o DJEN', async (estado, texto) => {
  abrirCom({ estado, ...SEM_HORA });

  const alerta = await screen.findByRole('alert');
  expect(alerta).toHaveTextContent(texto);
  expect(within(alerta).getByRole('link', { name: 'Confira no DJEN' })).toBeInTheDocument();
});

// --- Visão do advogado: só as próprias OABs --------------------------------------------

const ATRASADA: Partial<BuscaStatus> = { estado: 'atrasada', ...SEM_HORA, desde: '2026-12-27T08:06:00+00:00' };
const propria = (campos: Partial<BuscaStatus>) => abrirCom({ visao: 'propria', ...campos });

test.each<[Partial<BuscaStatus>, string]>([
  [{ estado: 'em_dia' }, 'Suas publicações: atualizadas hoje às 05:06.'],
  [{ estado: 'buscando' }, 'Buscando suas publicações… Última atualização: hoje às 05:06.'],
  [{ estado: 'buscando', ...SEM_HORA }, 'Buscando suas publicações…'],
])('advogado, sem problema: o texto fala das próprias publicações: %o', async (campos, texto) => {
  propria(campos);

  await waitFor(() => expect(screen.getAllByRole('status').map((el) => el.textContent)).toContain(texto));
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

const OAB_DO_RUI = [{ nome: 'Rui Teste', oab: '12x45/CE' }];
const FALHA_PROPRIA = 'A última busca das suas publicações falhou. O sistema vai tentar de novo em até 30 minutos.';

test.each<[Partial<BuscaStatus>, string]>([
  [ATRASADA, 'Não foi possível buscar suas publicações desde 27/12. Confira no DJEN.'],
  [{ ...ATRASADA, busca_em_curso: true },
    'Não foi possível buscar suas publicações desde 27/12. Confira no DJEN. Buscando suas publicações…'],
  [{ ...ATRASADA, falhou: true },
    `Não foi possível buscar suas publicações desde 27/12. Confira no DJEN. ${FALHA_PROPRIA}`],
  [{ ...ATRASADA, advogados_afetados: [{ nome: 'Rui Teste', oab: '678/RN' }] },
    'Não foi possível buscar suas publicações desde 27/12. Confira no DJEN.Suas OABs afetadas: 678/RN.'],
  [{ estado: 'buscando', falhou: true },
    `${FALHA_PROPRIA} Última atualização: hoje às 05:06. Confira no DJEN.`],
  [{ estado: 'em_dia', oabs_invalidas: OAB_DO_RUI },
    'Suas publicações: atualizadas hoje às 05:06.Sua OAB inválida, fora da busca: 12x45/CE. Peça a um administrador para corrigir.'],
  [{ estado: 'sem_oab', ...SEM_HORA },
    'Suas publicações não podem ser buscadas: você não tem uma OAB válida cadastrada. Peça a um administrador para cadastrar ou corrigir sua OAB. Confira no DJEN.'],
  [{ estado: 'desligada', ...SEM_HORA },
    'A busca de publicações está desligada nesta instalação: nenhuma publicação nova sua vai chegar. Confira no DJEN.'],
])('advogado, com problema: o alerta fala com a pessoa: %o', async (campos, texto) => {
  propria(campos);

  expect((await screen.findByRole('alert')).textContent).toBe(texto);
});

const FALHOU = 'Não foi possível verificar se as publicações estão atualizadas. Confira no DJEN.';

test('se o status não carrega, diz que não conseguiu verificar', async () => {
  servidorFalso({
    'GET /publicacoes': () => json({ status: 'listado', publicacoes: [], total: 0 }),
    'GET /publicacoes/busca': () => json({ detail: 'erro técnico' }, 500),
  });
  abrirPublicacoes();

  expect(await screen.findByRole('alert')).toHaveTextContent(FALHOU);
  expect(screen.queryByText(/Atualizado|erro técnico/)).not.toBeInTheDocument();
});

test('se a nova consulta falha, o "Atualizado" anterior sai da tela', async () => {
  let respostas = 0;
  servidorFalso({
    'GET /publicacoes': () => json({ status: 'listado', publicacoes: [], total: 0 }),
    'GET /publicacoes/busca': () => (respostas++ === 0 ? json({ status: 'ok', busca: buscaStatus() }) : json({}, 500)),
  });
  abrirPublicacoes();
  await screen.findByText(/Atualizado hoje/);

  fireEvent(window, new Event('visibilitychange'));

  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(FALHOU));
  expect(screen.queryByText(/Atualizado hoje/)).not.toBeInTheDocument();
});
