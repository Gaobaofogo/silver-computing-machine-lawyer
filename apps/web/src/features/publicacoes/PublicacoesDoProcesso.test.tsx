import React from 'react';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useParams } from 'react-router-dom';
import { PublicacoesDoProcesso } from './PublicacoesDoProcesso';
import type { PublicacaoItem } from './publicacaoData';
import { json, publicacaoItem, servidorFalso } from './publicacoesTestUtils';

const Aberta: React.FC = () => <p>Publicação {useParams().id}</p>;

const abrir = (props: Partial<React.ComponentProps<typeof PublicacoesDoProcesso>> = {}) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter initialEntries={['/processos/p1']}>
      <Routes>
        <Route path="/processos/p1" element={
          <PublicacoesDoProcesso processoId="p1" temNumero buscaHistorico={null} {...props} />
        } />
        <Route path="/publicacoes/:id" element={<Aberta />} />
      </Routes>
    </MemoryRouter>
  </QueryClientProvider>,
);

const comLista = (publicacoes: PublicacaoItem[], total = publicacoes.length) =>
  servidorFalso({ 'GET /publicacoes': () => json({ status: 'listado', publicacoes, total }) });

const linhas = async () => {
  const tabela = await screen.findByRole('table', { name: 'Publicações do processo' });
  await within(tabela).findAllByText(/TRT7/);
  return within(tabela).getAllByRole('row').slice(1).map((linha) => within(linha));
};

describe('PublicacoesDoProcesso', () => {
  test('pede todas as situações deste Processo e marca cada uma, com o Histórico', async () => {
    const pedidos = comLista([
      publicacaoItem({ publicacao_id: 'a', lida: false }),
      publicacaoItem({ publicacao_id: 'b', tratada_em: '2026-12-28T12:00:00+00:00' }),
      publicacaoItem({ publicacao_id: 'c', cancelada_em: '2026-12-28T12:00:00+00:00' }),
      publicacaoItem({ publicacao_id: 'd', tratada_em: '2026-12-28T12:00:00+00:00', historico: true }),
    ]);
    abrir();

    const [pendente, tratada, cancelada, historico] = await linhas();
    expect(pendente.getByText('Pendente')).toBeInTheDocument();
    expect(pendente.getByText('Não lida')).toBeInTheDocument();
    expect(tratada.getByText('Tratada')).toBeInTheDocument();
    expect(tratada.queryByText('Histórico')).not.toBeInTheDocument();
    expect(cancelada.getByText('Cancelada')).toBeInTheDocument();
    expect(historico.getByText('Histórico')).toBeInTheDocument();
    expect(pedidos.map((p) => [p.path, p.params])).toEqual([
      ['/publicacoes', { processo_id: 'p1', situacao: 'todas', limit: '20', offset: '0' }],
    ]);
    // Já se está no Processo: a coluna dele não diz nada.
    expect(screen.queryByRole('columnheader', { name: 'Processo' })).not.toBeInTheDocument();
  });

  test('a linha abre a Publicação', async () => {
    comLista([publicacaoItem({ publicacao_id: 'a' })]);
    abrir();
    fireEvent.click((await linhas())[0].getByText('Intimação'));
    expect(await screen.findByText('Publicação a')).toBeInTheDocument();
  });

  test('passa as páginas', async () => {
    const pedidos = comLista([publicacaoItem()], 21);
    abrir();
    await linhas();
    fireEvent.click(screen.getByRole('button', { name: 'Próxima página' }));
    expect(await screen.findByText('Página 2 de 2')).toBeInTheDocument();
    expect(pedidos.map((p) => p.params.offset)).toEqual(['0', '20']);
  });

  test.each([
    ['aguardando', /ainda não terminou de buscar as publicações anteriores/i],
    ['falhou', /não foi possível buscar as publicações anteriores.*tentará de novo/i],
  ] as const)('histórico %s: avisa, e a lista vazia não diz que não há nenhuma', async (estado, aviso) => {
    comLista([]);
    abrir({ buscaHistorico: estado });
    expect(await screen.findByText('Nenhuma publicação até agora.')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(aviso);
  });

  test('histórico concluído ou nunca pedido: nenhum aviso', async () => {
    comLista([]);
    abrir({ buscaHistorico: 'concluida' });
    expect(await screen.findByText('Nenhuma publicação deste processo.')).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  test('sem número, explica por que não há publicações', async () => {
    comLista([]);
    abrir({ temNumero: false });
    expect(await screen.findByText(/preencha o número do processo/i)).toBeInTheDocument();
  });

  test('falha ao carregar vira aviso', async () => {
    servidorFalso({ 'GET /publicacoes': () => json({}, 500) });
    abrir();
    expect(await screen.findByRole('alert')).toHaveTextContent(/publicações/);
  });
});
