/** Apoio dos testes das telas de Publicações: dados inventados e servidor falso. Só para testes. */
import React from 'react';
import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { vi } from 'vitest';
import { ConfirmProvider } from '../../ui/useConfirm';
import { ToastProvider } from '../../ui/Toast';
import { PublicacaoDetalhe } from './PublicacaoDetalhe';
import { PublicacaoList } from './PublicacaoList';
import type { Publicacao, PublicacaoItem } from './publicacaoData';

export const publicacaoItem = (campos: Partial<PublicacaoItem> = {}): PublicacaoItem => ({
  publicacao_id: 'pub1',
  processo_id: 'p1',
  numero_processo: '0001234-56.2026.5.07.0001',
  data_disponibilizacao: '2026-12-28',
  tribunal: 'TRT7',
  orgao: '1ª Vara de Teste',
  tipo: 'Intimação',
  trecho: 'Fica a parte intimada…',
  lida: true,
  tratada_em: null,
  cancelada_em: null,
  historico: false,
  ...campos,
});

export const publicacao = (campos: Partial<Publicacao> = {}): Publicacao => ({
  publicacao_id: 'pub1',
  processo_id: 'p1',
  numero_processo: '0001234-56.2026.5.07.0001',
  data_disponibilizacao: '2026-12-28',
  tribunal: 'TRT7',
  orgao: '1ª Vara de Teste',
  tipo: 'Intimação',
  tipo_documento: 'Despacho',
  classe: 'AÇÃO TRABALHISTA',
  meio: 'D',
  link: 'https://tribunal.invalid/processo',
  texto: 'Primeiro parágrafo.\n\nSegundo parágrafo.',
  destinatarios: [{ nome: 'Fulano de Teste', polo: 'A' }, { nome: 'Empresa de Teste', polo: 'P' }],
  advogados: [{ nome: 'Ana Teste', numero: '12345', uf: 'CE' }],
  tratada_em: null,
  tratada_por: null,
  nota: null,
  cancelada_em: null,
  motivo_cancelamento: null,
  historico: false,
  proxima_pendente_id: null,
  ...campos,
});

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

export interface Pedido { method: string; path: string; params: Record<string, string>; init?: RequestInit }

/** Servidor falso: responde por método e caminho; o que não tiver resposta é 404. Devolve os pedidos. */
export const servidorFalso = (rotas: Record<string, (pedido: Pedido) => Response>): Pedido[] => {
  const pedidos: Pedido[] = [];
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost');
    const pedido = { method: init?.method ?? 'GET', path: url.pathname, params: Object.fromEntries(url.searchParams), init };
    pedidos.push(pedido);
    return rotas[`${pedido.method} ${pedido.path}`]?.(pedido) ?? json({ detail: 'nao encontrado' }, 404);
  }));
  return pedidos;
};

const Endereco: React.FC = () => {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <div data-testid="endereco">{decodeURIComponent(pathname + search)}</div>
      <button type="button" onClick={() => navigate(-1)}>Voltar do navegador</button>
    </>
  );
};

/** Abre a lista ou a página de uma Publicação, sem o resto do App. */
export const abrirPublicacoes = (
  url = '/publicacoes',
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
) => render(
  <QueryClientProvider client={qc}>
    <ToastProvider>
      <ConfirmProvider>
        <MemoryRouter initialEntries={[url]}>
          <Routes>
            <Route path="/publicacoes" element={<PublicacaoList />} />
            <Route path="/publicacoes/:id" element={<PublicacaoDetalhe id="pub1" />} />
          </Routes>
          <Endereco />
        </MemoryRouter>
      </ConfirmProvider>
    </ToastProvider>
  </QueryClientProvider>,
);
