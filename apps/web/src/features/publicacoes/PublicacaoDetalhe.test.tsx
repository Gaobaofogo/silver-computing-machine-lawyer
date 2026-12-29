import { afterEach, expect, test, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { screen, waitFor, within } from '@testing-library/react';
import { abrirPublicacoes, json, publicacao, servidorFalso } from './publicacoesTestUtils';
import type { Publicacao } from './publicacaoData';

afterEach(() => { vi.unstubAllGlobals(); });

const abrir = async (campos: Partial<Publicacao> = {}, qc?: QueryClient) => {
  servidorFalso({ 'GET /publicacoes/pub1': () => json({ status: 'consultado', publicacao: publicacao(campos) }) });
  abrirPublicacoes('/publicacoes/pub1', qc);
  await screen.findByRole('heading', { level: 1 });
};
const valor = (termo: string) => screen.getByText(termo, { selector: 'dt' }).nextElementSibling as HTMLElement;
const linkDoTribunal = () => screen.queryByRole('link', { name: /site do tribunal/ });

test('mostra os dados, os destinatários, os advogados e o link para o Processo', async () => {
  await abrir();

  expect(screen.getByRole('heading', { level: 1, name: 'Intimação' })).toBeInTheDocument();
  expect(valor('Data de disponibilização')).toHaveTextContent('28/12/2026');
  expect(valor('Tribunal')).toHaveTextContent('TRT7');
  expect(valor('Órgão')).toHaveTextContent('1ª Vara de Teste');
  expect(valor('Tipo de documento')).toHaveTextContent('Despacho');
  expect(within(valor('Destinatários')).getAllByRole('listitem').map((i) => i.textContent))
    .toEqual(['Fulano de Teste (polo ativo)', 'Empresa de Teste (polo passivo)']);
  expect(within(valor('Advogados')).getAllByRole('listitem').map((i) => i.textContent))
    .toEqual(['Ana Teste (OAB/CE 12345)']);
  expect(screen.getByRole('link', { name: '0001234-56.2026.5.07.0001' })).toHaveAttribute('href', '/processos/p1');
});

test('a cancelada diz quando e por quê, e mantém o teor', async () => {
  await abrir({ cancelada_em: '2026-12-29T12:30:00+00:00', motivo_cancelamento: 'Erro material', texto: 'Teor original.' });

  expect(valor('Situação')).toHaveTextContent('Cancelada');
  expect(valor('Cancelada em')).toHaveTextContent('29/12/2026 às 09:30');
  expect(valor('Motivo do cancelamento')).toHaveTextContent('Erro material');
  expect(screen.getByText('Teor original.')).toBeInTheDocument();
});

test.each([null, ' '])('cancelada sem motivo (%j): a página diz que ele não foi informado', async (motivo) => {
  await abrir({ cancelada_em: '2026-12-29T12:30:00+00:00', motivo_cancelamento: motivo });

  expect(valor('Motivo do cancelamento')).toHaveTextContent('Não informado pelo DJEN');
});

test('a que não foi cancelada não fala em cancelamento', async () => {
  await abrir();

  expect(screen.queryByText(/cancela/i)).not.toBeInTheDocument();
});

test('o teor é texto puro: mantém os parágrafos e mostra tags como caracteres', async () => {
  await abrir({ texto: 'Um.\n\n<b>Dois</b> <img src=x onerror="alert(1)">' });

  const teor = screen.getByRole('region', { name: 'Teor' });
  const texto = within(teor).getByText(/Um\./);
  expect(texto.textContent).toBe('Um.\n\n<b>Dois</b> <img src=x onerror="alert(1)">');
  expect(texto).toHaveClass('whitespace-pre-wrap');
  expect(teor.querySelector('b, img')).toBeNull();
});

test.each(['https://tribunal.invalid/x', 'http://tribunal.invalid/x'])(
  'o link do tribunal %s abre em nova aba sem o referrer', async (link) => {
    await abrir({ link });

    expect(linkDoTribunal()).toHaveAttribute('href', link);
    expect(linkDoTribunal()).toHaveAttribute('target', '_blank');
    expect(linkDoTribunal()?.getAttribute('rel')?.split(' ')).toEqual(expect.arrayContaining(['noopener', 'noreferrer']));
  },
);

test.each([null, '', 'javascript:alert(1)', 'ftp://tribunal.invalid/x', '/processos/1', 'tribunal.invalid'])(
  'sem link do tribunal quando ele é %s', async (link) => {
    await abrir({ link });

    expect(linkDoTribunal()).not.toBeInTheDocument();
  },
);

test('faltando dados, a página abre só com o que há', async () => {
  await abrir({ tipo: null, orgao: null, destinatarios: [], advogados: [{ nome: 'Ana Teste', numero: null, uf: null }] });

  expect(screen.getByRole('heading', { level: 1, name: 'Publicação' })).toBeInTheDocument();
  expect(screen.queryByText('Órgão')).not.toBeInTheDocument();
  expect(screen.queryByText('Destinatários')).not.toBeInTheDocument();
  expect(valor('Advogados')).toHaveTextContent(/^Ana Teste$/);
});

test('abrir deixa a lista guardada desatualizada, para ela mostrar a leitura', async () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  const chave = ['entity-list', '/publicacoes', {}, 1];
  qc.setQueryData(chave, { publicacoes: [], total: 0 });

  await abrir({}, qc);

  await waitFor(() => expect(qc.getQueryState(chave)?.isInvalidated).toBe(true));
});

test('Publicação que não existe neste Escritório', async () => {
  servidorFalso({ 'GET /publicacoes/pub1': () => json({ detail: 'publicacao nao encontrada' }, 404) });
  abrirPublicacoes('/publicacoes/pub1');

  expect(await screen.findByRole('alert')).toHaveTextContent('Publicação não encontrada.');
});

test('outra falha não se passa por Publicação inexistente', async () => {
  servidorFalso({ 'GET /publicacoes/pub1': () => json({}, 500) });
  abrirPublicacoes('/publicacoes/pub1');

  expect(await screen.findByRole('alert')).toHaveTextContent('Erro ao carregar a publicação.');
});
