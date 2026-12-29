import { afterEach, expect, test, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { abrirPublicacoes, json, publicacao, publicacaoItem, servidorFalso } from './publicacoesTestUtils';
import type { Publicacao } from './publicacaoData';

afterEach(() => { vi.unstubAllGlobals(); });

const TRATADA = { tratada_em: '2026-12-28T12:30:00+00:00', tratada_por: 'Ana Teste', nota: 'Prazo na agenda.' };
const ABERTA = { tratada_em: null, tratada_por: null, nota: null };

/** Servidor com uma Publicação que `tratar` e `reabrir` mudam de verdade. */
const servidor = (inicial: Partial<Publicacao> = {}, rotas: Parameters<typeof servidorFalso>[0] = {}) => {
  const estado = { atual: publicacao(inicial) };
  const pedidos = servidorFalso({
    'GET /publicacoes/pub1': () => json({ status: 'consultado', publicacao: estado.atual }),
    'GET /publicacoes': () => {
      const publicacoes = estado.atual.tratada_em ? [] : [publicacaoItem()];
      return json({ status: 'listado', publicacoes, total: publicacoes.length });
    },
    'POST /publicacoes/pub1/tratar': ({ init }) => {
      const { nota } = JSON.parse(String(init?.body));
      estado.atual = { ...estado.atual, ...TRATADA, nota };
      return json({ status: 'tratada', publicacao: estado.atual });
    },
    'POST /publicacoes/pub1/reabrir': () => {
      estado.atual = { ...estado.atual, ...ABERTA };
      return json({ status: 'reaberta', publicacao: estado.atual });
    },
    ...rotas,
  });
  return { estado, pedidos };
};
const tratamento = () => screen.findByRole('region', { name: 'Tratamento' });
const botaoTratar = () => screen.findByRole('button', { name: 'Marcar como tratada' });
const botaoConfirmar = () => screen.findByRole('button', { name: 'Desfazer e apagar a nota' });
const corpos = (pedidos: ReturnType<typeof servidorFalso>, path: string) =>
  pedidos.filter((p) => p.method === 'POST' && p.path === path).map((p) => JSON.parse(String(p.init?.body ?? 'null')));

test('marcar com nota fica na página, mostra nota, autor e hora, e oferece a próxima pendente', async () => {
  const { pedidos } = servidor({ proxima_pendente_id: 'pub2' });
  abrirPublicacoes('/publicacoes/pub1');

  fireEvent.change(await screen.findByLabelText('Nota (opcional)'), { target: { value: 'Prazo na agenda.' } });
  fireEvent.click(await botaoTratar());

  const secao = await tratamento();
  expect(await within(secao).findByText('Tratada por Ana Teste em 28/12/2026 às 09:30.')).toBeInTheDocument();
  expect(within(secao).getByText('Prazo na agenda.')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Marcar como tratada' })).not.toBeInTheDocument();
  expect(within(secao).getByRole('link', { name: 'Próxima pendente' })).toHaveAttribute('href', '/publicacoes/pub2');
  expect(screen.getByTestId('endereco')).toHaveTextContent('/publicacoes/pub1');
  expect(corpos(pedidos, '/publicacoes/pub1/tratar')).toEqual([{ nota: 'Prazo na agenda.' }]);
  // O botão clicado sumiu: o foco fica na seção, e não no começo da página.
  expect(secao).toHaveFocus();
});

test('a nota é opcional e cabe em 2.000 caracteres', async () => {
  const { pedidos } = servidor();
  abrirPublicacoes('/publicacoes/pub1');

  expect(await screen.findByLabelText('Nota (opcional)')).toHaveAttribute('maxlength', '2000');
  fireEvent.click(await botaoTratar());

  await screen.findByText(/^Tratada por Ana Teste/);
  expect(corpos(pedidos, '/publicacoes/pub1/tratar')).toEqual([{ nota: '' }]);
});

test('desfazer volta a pendente, sem nota nem autor', async () => {
  servidor(TRATADA);
  abrirPublicacoes('/publicacoes/pub1');

  fireEvent.click(await screen.findByRole('button', { name: 'Desfazer tratada' }));
  fireEvent.click(await botaoConfirmar());

  expect(await botaoTratar()).toBeInTheDocument();
  expect(screen.queryByText(/Tratada por/)).not.toBeInTheDocument();
  expect(screen.queryByText('Prazo na agenda.')).not.toBeInTheDocument();
  expect(screen.getByLabelText('Nota (opcional)')).toHaveValue('');
});

test('desfazer com nota pede confirmação, e cancelar não muda nada', async () => {
  const { pedidos } = servidor(TRATADA);
  abrirPublicacoes('/publicacoes/pub1');

  fireEvent.click(await screen.findByRole('button', { name: 'Desfazer tratada' }));
  expect(await screen.findByText(/a nota será apagada/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));

  await waitFor(() => expect(screen.queryByText(/a nota será apagada/)).not.toBeInTheDocument());
  expect(screen.getByText('Prazo na agenda.')).toBeInTheDocument();
  expect(corpos(pedidos, '/publicacoes/pub1/reabrir')).toEqual([]);
});

test('a nota aparece como texto, com as quebras de linha', async () => {
  servidor({ ...TRATADA, nota: 'Um.\n<b>Dois</b>' });
  abrirPublicacoes('/publicacoes/pub1');

  const nota = within(await tratamento()).getByText(/Um\./);
  expect(nota.textContent).toBe('Um.\n<b>Dois</b>');
  expect(nota).toHaveClass('whitespace-pre-wrap');
});

test('tratada sem autor (Histórico) mostra só a data', async () => {
  servidor({ ...TRATADA, tratada_por: null, nota: null, historico: true });
  abrirPublicacoes('/publicacoes/pub1');

  expect(await screen.findByText('Tratada em 28/12/2026 às 09:30.')).toBeInTheDocument();
});

test('sem próxima pendente, a página diz isso', async () => {
  servidor({ proxima_pendente_id: null });
  abrirPublicacoes('/publicacoes/pub1');

  expect(await screen.findByText('Não há outra pendente depois desta na lista.')).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Próxima pendente' })).not.toBeInTheDocument();
});

test.each([
  ['tratar', {}, 'Marcar como tratada'],
  ['desfazer', { ...TRATADA, nota: null }, 'Desfazer tratada'],
] as const)('%s deixa a lista guardada desatualizada', async (_acao, inicial, botao) => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  const chave = ['entity-list', '/publicacoes', {}, 1];
  servidor(inicial);
  abrirPublicacoes('/publicacoes/pub1', qc);
  const alvo = await screen.findByRole('button', { name: botao });
  // Abrir já invalida a lista: guarda-a de novo para ver só o efeito da ação.
  await waitFor(() => expect(qc.isFetching()).toBe(0));
  qc.setQueryData(chave, { publicacoes: [], total: 0 });
  expect(qc.getQueryState(chave)?.isInvalidated).toBe(false);

  fireEvent.click(alvo);

  await waitFor(() => expect(qc.getQueryState(chave)?.isInvalidated).toBe(true));
});

test('se um colega marcou antes, avisa e mostra o estado atual', async () => {
  const { estado } = servidor({}, {
    'POST /publicacoes/pub1/tratar': () => json({ detail: 'publicacao ja tratada' }, 409),
  });
  abrirPublicacoes('/publicacoes/pub1');
  fireEvent.change(await screen.findByLabelText('Nota (opcional)'), { target: { value: 'Minha nota' } });
  estado.atual = publicacao({ ...TRATADA, tratada_por: 'Bia Teste' });

  fireEvent.click(await botaoTratar());

  expect(await screen.findByText('Esta publicação já foi marcada como tratada por outra pessoa.')).toBeInTheDocument();
  expect(await screen.findByText('Tratada por Bia Teste em 28/12/2026 às 09:30.')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Marcar como tratada' })).not.toBeInTheDocument();
});

test('outra falha ao marcar avisa e mantém a nota digitada', async () => {
  servidor({}, { 'POST /publicacoes/pub1/tratar': () => json({}, 500) });
  abrirPublicacoes('/publicacoes/pub1');
  fireEvent.change(await screen.findByLabelText('Nota (opcional)'), { target: { value: 'Minha nota' } });

  fireEvent.click(await botaoTratar());

  expect(await screen.findByText('Erro ao marcar a publicação como tratada.')).toBeInTheDocument();
  expect(screen.getByLabelText('Nota (opcional)')).toHaveValue('Minha nota');
  expect(await botaoTratar()).toBeEnabled();
});

test('falha ao desfazer avisa e a Publicação segue tratada', async () => {
  servidor(TRATADA, { 'POST /publicacoes/pub1/reabrir': () => json({}, 500) });
  abrirPublicacoes('/publicacoes/pub1');

  fireEvent.click(await screen.findByRole('button', { name: 'Desfazer tratada' }));
  fireEvent.click(await botaoConfirmar());

  expect(await screen.findByText('Erro ao desfazer a tratada.')).toBeInTheDocument();
  expect(screen.getByText(/^Tratada por Ana Teste/)).toBeInTheDocument();
});

test('uma falha ao atualizar em segundo plano não apaga a nota digitada', async () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  let fora = false;
  servidor({}, {
    'GET /publicacoes/pub1': () => (fora ? json({}, 500) : json({ status: 'consultado', publicacao: publicacao() })),
  });
  abrirPublicacoes('/publicacoes/pub1', qc);
  fireEvent.change(await screen.findByLabelText('Nota (opcional)'), { target: { value: 'Minha nota' } });
  fora = true;

  await qc.refetchQueries({ queryKey: ['publicacao', 'pub1'] });

  expect(screen.getByLabelText('Nota (opcional)')).toHaveValue('Minha nota');
});
