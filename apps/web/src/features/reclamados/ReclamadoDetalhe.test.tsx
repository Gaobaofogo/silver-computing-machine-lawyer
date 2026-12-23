import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { vi, beforeEach, afterEach } from 'vitest';
import { ReclamadoDetalhe } from './ReclamadoDetalhe';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '../../ui/Toast';
import { openActionMenu } from '../../ui/actionMenuTestUtils';

const renderWithQc = (ui: React.ReactElement) => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ToastProvider>{ui}</ToastProvider>
    </QueryClientProvider>,
  );
};


const okJson = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });

const RECLAMADO = {
  reclamado_id: 'r1', tipo: 'pf', cpf: '***.***.***-00',
  endereco: { logradouro: 'Rua B', numero: '20', bairro: 'Aldeota', cidade: 'Fortaleza', uf: 'CE', cep: '60100-000' },
};

describe('ReclamadoDetalhe', () => {
  beforeEach(() => {
    global.fetch = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/reclamados/r1') return Promise.resolve(okJson({ status: 'consultado', reclamado: RECLAMADO }));
      return Promise.resolve(okJson({ detail: 'not found' }, 404));
    }) as any;
  });

  test('exibe CPF mascarado retornado pelo backend', async () => {
    renderWithQc(<ReclamadoDetalhe id="r1" />);
    await waitFor(() => expect(screen.getByTestId('doc')).toHaveTextContent('***.***.***-00'));
  });

  test('exibe mensagem de erro quando API falha', async () => {
    renderWithQc(<ReclamadoDetalhe id="nope" />);
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/Erro na API/));
  });
});

describe('ReclamadoDetalhe — Gerar documento', () => {
  const pdf = (filename: string) =>
    new Response(new Blob(['%PDF-1.4'], { type: 'application/pdf' }), {
      status: 200,
      headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename=${filename}` },
    });

  let downloads: string[];
  let reclamadoResponse: () => Promise<Response>;
  let reportResponse: () => Promise<Response>;

  beforeEach(() => {
    downloads = [];
    reclamadoResponse = () => Promise.resolve(okJson({ status: 'consultado', reclamado: RECLAMADO }));
    reportResponse = () => Promise.resolve(pdf('processos_reclamado_servidor.pdf'));
    (URL as any).createObjectURL = vi.fn(() => 'blob:fake');
    (URL as any).revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download);
    });
    global.fetch = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/reclamados/r1') return reclamadoResponse();
      if (url.startsWith('/reports/')) return reportResponse();
      return Promise.resolve(okJson({ detail: 'not found' }, 404));
    }) as any;
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const gatilho = () => screen.findByRole('button', { name: 'Gerar Documento' });

  const itemProcessos = async () => {
    openActionMenu(await gatilho());
    return screen.findByRole('menuitem', { name: 'Processos' });
  };

  const gerarProcessos = async () => {
    fireEvent.click(await itemProcessos());
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
  };

  test('não aparece enquanto o reclamado carrega; aparece na área de ações depois', async () => {
    let release!: () => void;
    reclamadoResponse = () => new Promise((r) => {
      release = () => r(okJson({ status: 'consultado', reclamado: RECLAMADO }));
    });
    renderWithQc(<ReclamadoDetalhe id="r1" />);
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: 'Gerar Documento' })).not.toBeInTheDocument();
    release();
    const botao = await gatilho();
    expect(botao).toHaveTextContent('Gerar Documento');
    expect(botao.querySelector('svg')).not.toBeNull();
    expect(botao).toHaveAttribute('aria-haspopup', 'menu');
    expect(screen.getByRole('region', { name: 'Ações' })).toContainElement(botao);
  });

  test('não aparece quando o carregamento falha', async () => {
    renderWithQc(<ReclamadoDetalhe id="nope" />);
    await screen.findByRole('alert');
    expect(screen.queryByRole('button', { name: 'Gerar Documento' })).not.toBeInTheDocument();
  });

  test('o menu tem o título "Gerar documento" e o item Processos', async () => {
    renderWithQc(<ReclamadoDetalhe id="r1" />);
    await itemProcessos();
    expect(within(screen.getByRole('menu')).getByText('Gerar documento')).toBeInTheDocument();
    expect(screen.getAllByRole('menuitem').map((i) => i.textContent)).toEqual(['Processos']);
  });

  test('Processos baixa do endpoint do reclamado com o nome do servidor', async () => {
    renderWithQc(<ReclamadoDetalhe id="r1" />);
    await gerarProcessos();
    await waitFor(() => expect(downloads).toEqual(['processos_reclamado_servidor.pdf']));
    const call = (global.fetch as any).mock.calls.find((c: any[]) => String(c[0]).startsWith('/reports/'));
    expect(call[0]).toBe('/reports/processos-por-reclamado/r1');
  });

  test('durante a geração o botão fica ocupado e Processos desabilitado', async () => {
    let release!: () => void;
    reportResponse = () => new Promise((r) => { release = () => r(pdf('x.pdf')); });
    renderWithQc(<ReclamadoDetalhe id="r1" />);
    const botao = await gatilho();
    await gerarProcessos();
    await waitFor(() => expect(botao).toHaveAttribute('aria-busy', 'true'));
    expect(await itemProcessos()).toHaveAttribute('aria-disabled', 'true');
    fireEvent.keyDown(screen.getByRole('menuitem', { name: 'Processos' }), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
    release();
    await waitFor(() => expect(botao).toHaveAttribute('aria-busy', 'false'));
    expect(await itemProcessos()).not.toHaveAttribute('aria-disabled');
  });

  test('erro do backend aparece num aviso de erro com o detail', async () => {
    reportResponse = () => Promise.resolve(okJson({ detail: 'Nenhum processo cadastrado para este reclamado' }, 404));
    renderWithQc(<ReclamadoDetalhe id="r1" />);
    await gerarProcessos();
    const toast = await screen.findByText('Nenhum processo cadastrado para este reclamado');
    expect(toast.closest('[data-tone]')).toHaveAttribute('data-tone', 'error');
    expect(downloads).toEqual([]);
  });
});
