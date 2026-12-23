import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { vi, beforeEach, afterEach } from 'vitest';
import { ClienteDetalhe } from './ClienteDetalhe';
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

const CLIENTE = {
  id: 'c1', nome_completo: 'Maria Silva', cpf: '***.***.***-70', estado_civil: 'Casado',
  telefone: '85999999999', email: 'maria@x.com',
  endereco: { logradouro: 'Rua A', numero: '10', bairro: 'Centro', cidade: 'Fortaleza', uf: 'CE', cep: '60000-000' },
};

describe('ClienteDetalhe', () => {
  beforeEach(() => {
    global.fetch = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/clientes/c1') return Promise.resolve(okJson({ status: 'consultado', cliente: CLIENTE }));
      return Promise.resolve(okJson({ detail: 'not found' }, 404));
    }) as any;
  });

  test('exibe CPF mascarado retornado pelo backend', async () => {
    renderWithQc(<ClienteDetalhe id="c1" />);
    await waitFor(() => expect(screen.getByTestId('cpf')).toHaveTextContent('***.***.***-70'));
    expect(screen.getByText('Maria Silva')).toBeInTheDocument();
  });

  test('exibe mensagem de erro quando API falha', async () => {
    renderWithQc(<ClienteDetalhe id="inexistente" />);
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/Erro na API/));
  });
});

describe('ClienteDetalhe — Gerar documento', () => {
  const pdf = (filename: string) =>
    new Response(new Blob(['%PDF-1.4'], { type: 'application/pdf' }), {
      status: 200,
      headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename=${filename}` },
    });

  let downloads: string[];
  let clienteResponse: () => Promise<Response>;
  let reportResponse: () => Promise<Response>;

  const fetchedUrls = (): string[] => (global.fetch as any).mock.calls.map((c: any[]) => String(c[0]));

  beforeEach(() => {
    downloads = [];
    clienteResponse = () => Promise.resolve(okJson({ status: 'consultado', cliente: CLIENTE }));
    reportResponse = () => Promise.resolve(pdf('documento_servidor.pdf'));
    (URL as any).createObjectURL = vi.fn(() => 'blob:fake');
    (URL as any).revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download);
    });
    global.fetch = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/clientes/c1') return clienteResponse();
      if (/^\/reports\/contrato\/[^/?]+\/processos$/.test(url)) return Promise.resolve(okJson({ processos: [] }));
      if (/^\/reports\/processos-por-cliente\/[^/?]+\/reclamados$/.test(url)) return Promise.resolve(okJson({ reclamados: [] }));
      if (url.startsWith('/reports/')) return reportResponse();
      return Promise.resolve(okJson({ detail: 'not found' }, 404));
    }) as any;
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const gatilho = () => screen.findByRole('button', { name: 'Gerar Documento' });

  const item = async (nome: string) => {
    openActionMenu(await gatilho());
    return screen.findByRole('menuitem', { name: nome });
  };

  const escolher = async (nome: string) => {
    fireEvent.click(await item(nome));
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
  };

  test('não aparece enquanto o cliente carrega; aparece na área de ações depois', async () => {
    let release!: () => void;
    clienteResponse = () => new Promise((r) => {
      release = () => r(okJson({ status: 'consultado', cliente: CLIENTE }));
    });
    renderWithQc(<ClienteDetalhe id="c1" />);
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
    renderWithQc(<ClienteDetalhe id="nope" />);
    await screen.findByRole('alert');
    expect(screen.queryByRole('button', { name: 'Gerar Documento' })).not.toBeInTheDocument();
  });

  test('o menu tem o título "Gerar documento" e os quatro documentos na ordem da linha', async () => {
    renderWithQc(<ClienteDetalhe id="c1" />);
    await item('Procuração');
    expect(within(screen.getByRole('menu')).getByText('Gerar documento')).toBeInTheDocument();
    expect(screen.getAllByRole('menuitem').map((i) => i.textContent)).toEqual([
      'Declaração de Hipossuficiência', 'Procuração', 'Contrato…', 'Processos…',
    ]);
  });

  test.each([
    ['Declaração de Hipossuficiência', '/reports/hipossufencia/c1'],
    ['Procuração', '/reports/procuracao/c1'],
  ])('%s baixa do endpoint do cliente com o nome do servidor', async (nome, endpoint) => {
    renderWithQc(<ClienteDetalhe id="c1" />);
    await escolher(nome);
    await waitFor(() => expect(downloads).toEqual(['documento_servidor.pdf']));
    expect(fetchedUrls().filter((u) => u.startsWith('/reports/'))).toEqual([endpoint]);
  });

  test('Contrato… abre o diálogo de Contrato por Cliente deste cliente', async () => {
    renderWithQc(<ClienteDetalhe id="c1" />);
    await escolher('Contrato…');
    expect(await screen.findByRole('dialog', { name: 'Contrato por Cliente — Maria Silva' })).toBeInTheDocument();
    await waitFor(() => expect(fetchedUrls()).toContain('/reports/contrato/c1/processos'));
  });

  test('Processos… abre o diálogo de Processos por Cliente deste cliente', async () => {
    renderWithQc(<ClienteDetalhe id="c1" />);
    await escolher('Processos…');
    expect(await screen.findByRole('dialog', { name: 'Processos por Cliente — Maria Silva' })).toBeInTheDocument();
    await waitFor(() => expect(fetchedUrls()).toContain('/reports/processos-por-cliente/c1/reclamados'));
  });

  test('durante a geração o botão fica ocupado e os itens desabilitados', async () => {
    let release!: () => void;
    reportResponse = () => new Promise((r) => { release = () => r(pdf('x.pdf')); });
    renderWithQc(<ClienteDetalhe id="c1" />);
    const botao = await gatilho();
    await escolher('Procuração');
    await waitFor(() => expect(botao).toHaveAttribute('aria-busy', 'true'));
    await item('Procuração');
    for (const i of screen.getAllByRole('menuitem')) expect(i).toHaveAttribute('aria-disabled', 'true');
    fireEvent.keyDown(screen.getByRole('menuitem', { name: 'Procuração' }), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
    release();
    await waitFor(() => expect(botao).toHaveAttribute('aria-busy', 'false'));
    await item('Procuração');
    for (const i of screen.getAllByRole('menuitem')) expect(i).not.toHaveAttribute('aria-disabled');
  });

  test('erro do backend no download direto aparece num aviso de erro com o detail', async () => {
    reportResponse = () => Promise.resolve(okJson({ detail: 'Cliente sem endereço cadastrado' }, 422));
    renderWithQc(<ClienteDetalhe id="c1" />);
    await escolher('Declaração de Hipossuficiência');
    const toast = await screen.findByText('Cliente sem endereço cadastrado');
    expect(toast.closest('[data-tone]')).toHaveAttribute('data-tone', 'error');
    expect(downloads).toEqual([]);
  });
});
