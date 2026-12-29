import { afterEach, expect, test, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { abrirPublicacoes, json, publicacao, publicacaoItem, servidorFalso } from './publicacoesTestUtils';
import type { PublicacaoItem } from './publicacaoData';

afterEach(() => { vi.unstubAllGlobals(); });

const listagem = (publicacoes: PublicacaoItem[], total = publicacoes.length) => ({
  'GET /publicacoes': () => json({ status: 'listado', publicacoes, total }),
});
const linha = async (texto: string) => (await screen.findByText(texto)).closest('tr') as HTMLElement;

test('mostra as colunas, a primeira página e o total', async () => {
  const pedidos = servidorFalso(listagem([publicacaoItem()], 45));
  abrirPublicacoes();

  const celulas = within(await linha('Fica a parte intimada…')).getAllByRole('cell').map((c) => c.textContent);
  expect(screen.getByRole('heading', { level: 1, name: 'Publicações' })).toBeInTheDocument();
  expect(screen.getAllByRole('columnheader').map((c) => c.textContent))
    .toEqual(['Data', 'Tipo', 'Processo', 'Tribunal e órgão', 'Trecho', 'Situação']);
  expect(celulas.slice(0, 3)).toEqual(['28/12/2026', 'Intimação', '0001234-56.2026.5.07.0001']);
  expect(celulas[3]).toContain('TRT7');
  expect(celulas[3]).toContain('1ª Vara de Teste');
  expect(celulas[5]).toBe('Pendente');
  expect(pedidos.map((p) => p.params)).toEqual([{ limit: '20', offset: '0' }]);
  expect(screen.getByRole('navigation', { name: 'Paginação' })).toHaveTextContent('Página 1 de 3');
});

test('a não lida fica em negrito e diz "Não lida"; a lida, não', async () => {
  servidorFalso(listagem([
    publicacaoItem({ publicacao_id: 'nova', trecho: 'Texto novo', lida: false }),
    publicacaoItem({ publicacao_id: 'vista', trecho: 'Texto visto', lida: true }),
  ]));
  abrirPublicacoes();

  const nova = await linha('Texto novo');
  const vista = await linha('Texto visto');
  expect(within(nova).getByText('Não lida')).toBeInTheDocument();
  expect(nova).toHaveClass('font-semibold');
  expect(within(vista).queryByText('Não lida')).not.toBeInTheDocument();
  expect(vista).not.toHaveClass('font-semibold');
});

test('a cancelada é avisada em texto', async () => {
  servidorFalso(listagem([publicacaoItem({ cancelada_em: '2026-12-29T12:00:00+00:00' })]));
  abrirPublicacoes();

  expect(within(await linha('Fica a parte intimada…')).getByText('Cancelada')).toBeInTheDocument();
});

test('o aviso do que a busca não inclui está sempre na tela, mesmo sem Publicações', async () => {
  servidorFalso(listagem([]));
  abrirPublicacoes();

  expect(await screen.findByText('Nenhuma publicação pendente.')).toBeInTheDocument();
  expect(screen.getByText(
    'Confira também os sites dos tribunais. A busca não inclui o STF nem processos não cadastrados.',
  )).toBeInTheDocument();
});

test('falha ao carregar aparece como alerta', async () => {
  servidorFalso({ 'GET /publicacoes': () => json({}, 500) });
  abrirPublicacoes();

  expect(await screen.findByRole('alert')).toHaveTextContent('Erro ao carregar publicações.');
});

test('a linha abre a Publicação, e abrir atualiza a lista', async () => {
  const pedidos = servidorFalso({
    ...listagem([publicacaoItem({ lida: false })]),
    'GET /publicacoes/pub1': () => json({ status: 'consultado', publicacao: publicacao() }),
  });
  abrirPublicacoes();

  fireEvent.click(await linha('Fica a parte intimada…'));

  expect(await screen.findByText(/Primeiro parágrafo/)).toBeInTheDocument();
  expect(screen.getByTestId('endereco')).toHaveTextContent('/publicacoes/pub1');
  await waitFor(() => expect(pedidos.map((p) => p.path)).toEqual(['/publicacoes', '/publicacoes/pub1']));
});
