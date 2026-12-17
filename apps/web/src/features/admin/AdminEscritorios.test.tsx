import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AdminEscritorios } from './AdminEscritorios';
import { ConfirmProvider } from '../../ui/useConfirm';
import { ToastProvider } from '../../ui/Toast';
import { buttonClassName } from '../../ui/Button';

const okJson = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });

const ESCRITORIOS = [
  { escritorio_id: 'e1', razao_social: 'Silva Advogados Ltda', nome_fantasia: 'Silva Adv', cnpj: '12.345.678/0001-90' },
];

const renderIt = (url = '/admin/escritorios') =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <ToastProvider>
        <ConfirmProvider>
          <MemoryRouter initialEntries={[url]}>
            <AdminEscritorios />
          </MemoryRouter>
        </ConfirmProvider>
      </ToastProvider>
    </QueryClientProvider>,
  );

const LocationProbe: React.FC = () => {
  const location = useLocation();
  return <div data-testid="location">{location.pathname + location.search}</div>;
};

// Abre a lista depois de outra página, com um botão que volta no histórico.
const renderAfterHome = (url: string) => {
  const Back: React.FC = () => {
    const navigate = useNavigate();
    return <button type="button" onClick={() => navigate(-1)}>Voltar</button>;
  };
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ToastProvider>
        <ConfirmProvider>
          <MemoryRouter initialEntries={['/inicio', url]} initialIndex={1}>
            <Routes>
              <Route path="/inicio" element={<div>inicio-page</div>} />
              <Route path="/admin/escritorios" element={<><AdminEscritorios /><LocationProbe /><Back /></>} />
            </Routes>
          </MemoryRouter>
        </ConfirmProvider>
      </ToastProvider>
    </QueryClientProvider>,
  );
};

const notifications = () => screen.getByRole('region', { name: /Notificações/ });

let deleteResponse: () => Response;

const confirmarExclusao = async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'Excluir' }));
  const confirmacao = await screen.findByRole('alertdialog', { name: /excluir escritório/i });
  fireEvent.click(within(confirmacao).getByRole('button', { name: 'Excluir' }));
};

const deleteCalls = () =>
  (global.fetch as any).mock.calls.filter((c: any[]) => c[1]?.method === 'DELETE');

describe('AdminEscritorios — exclusão', () => {
  beforeEach(() => {
    deleteResponse = () => okJson({ status: 'deletado' });
    global.fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (init?.method === 'DELETE') return Promise.resolve(deleteResponse());
      if (url === '/escritorios') return Promise.resolve(okJson({ status: 'listado', escritorios: ESCRITORIOS }));
      return Promise.resolve(okJson({ detail: 'nf' }, 404));
    }) as any;
  });
  afterEach(() => {
    vi.clearAllMocks();
  });

  test('Excluir pede confirmação nomeando o escritório; Cancelar não exclui', async () => {
    renderIt();
    fireEvent.click(await screen.findByRole('button', { name: 'Excluir' }));
    const confirmacao = await screen.findByRole('alertdialog', { name: /excluir escritório/i });
    expect(confirmacao).toHaveTextContent('Silva Adv');
    fireEvent.click(within(confirmacao).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(deleteCalls()).toHaveLength(0);
  });

  test('Excluir confirmado envia DELETE do escritório', async () => {
    renderIt();
    fireEvent.click(await screen.findByRole('button', { name: 'Excluir' }));
    const confirmacao = await screen.findByRole('alertdialog', { name: /excluir escritório/i });
    fireEvent.click(within(confirmacao).getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(deleteCalls()).toHaveLength(1));
    expect(String(deleteCalls()[0][0])).toBe('/escritorios/e1');
  });

  test('exclusão bem-sucedida mostra aviso de sucesso', async () => {
    renderIt();
    await confirmarExclusao();
    expect(await within(notifications()).findByText('Escritório excluído.')).toBeInTheDocument();
  });

  test('erro ao excluir mostra aviso de erro sem alert()', async () => {
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});
    deleteResponse = () => okJson({ detail: 'escritório possui vínculos' }, 409);
    renderIt();
    await confirmarExclusao();
    expect(await within(notifications()).findByText('escritório possui vínculos')).toBeInTheDocument();
    expect(alertSpy).not.toHaveBeenCalled();
    alertSpy.mockRestore();
  });
});

const VARIOS = [
  { escritorio_id: 'e1', razao_social: 'Silva Advogados Ltda', nome_fantasia: 'Silva Adv', cnpj: '12.345.678/0001-90' },
  { escritorio_id: 'e2', razao_social: 'Souza & Lima Sociedade', nome_fantasia: 'Souza Lima', cnpj: '11.222.333/0001-81' },
  { escritorio_id: 'e3', razao_social: 'Pereira Consultoria', nome_fantasia: 'Pereira', cnpj: '44.555.666/0001-00' },
];

describe('AdminEscritorios — lista e filtro', () => {
  beforeEach(() => {
    global.fetch = vi.fn((input: RequestInfo | URL) =>
      Promise.resolve(String(input) === '/escritorios'
        ? okJson({ status: 'listado', escritorios: VARIOS })
        : okJson({ detail: 'nf' }, 404)),
    ) as any;
  });
  afterEach(() => {
    vi.clearAllMocks();
  });

  const linhas = () => within(screen.getByRole('table', { name: 'Escritórios' })).getAllByRole('row').slice(1);

  test('lista todos os escritórios na tabela com o total', async () => {
    renderIt();
    expect(await screen.findByText('Souza Lima')).toBeInTheDocument();
    expect(linhas()).toHaveLength(3);
    expect(screen.getByText('3 registros')).toBeInTheDocument();
  });

  test('Editar é um link para a edição do escritório com a mesma cara de botão de Excluir', async () => {
    renderIt();
    await screen.findByText('Souza Lima');
    const linha = linhas()[1];
    const editar = within(linha).getByRole('link', { name: 'Editar' });
    expect(editar).toHaveAttribute('href', '/admin/escritorios/e2/edit');
    const classes = (c: string) => new Set(c.split(/\s+/).filter(Boolean));
    expect(classes(editar.className)).toEqual(classes(buttonClassName('ghost')));
    expect(editar).not.toHaveClass('underline');
  });

  test('não tem botão Filtrar; o formulário de filtros continua acessível', async () => {
    renderIt();
    await screen.findByText('Souza Lima');
    expect(screen.queryByRole('button', { name: 'Filtrar' })).not.toBeInTheDocument();
    expect(screen.getByRole('form', { name: 'Filtros' })).toBeInTheDocument();
  });

  test('filtra por razão social, nome fantasia ou CNPJ a cada tecla, sem nova requisição', async () => {
    renderIt();
    await screen.findByText('Souza Lima');
    const campo = screen.getByLabelText('Filtrar escritórios');
    fireEvent.change(campo, { target: { value: 'sociedade' } });
    expect(linhas()).toHaveLength(1);
    expect(screen.getByText('Souza Lima')).toBeInTheDocument();

    fireEvent.change(campo, { target: { value: '44.555' } });
    expect(screen.queryByText('Souza Lima')).not.toBeInTheDocument();
    expect(screen.getByText('Pereira')).toBeInTheDocument();
    expect(screen.getByText('1 registro')).toBeInTheDocument();

    fireEvent.change(campo, { target: { value: '' } });
    expect(linhas()).toHaveLength(3);
    expect((global.fetch as any).mock.calls).toHaveLength(1);
  });

  test('Limpar filtros fica visível e habilitado mesmo sem filtro', async () => {
    renderIt();
    await screen.findByText('Souza Lima');
    expect(screen.getByRole('button', { name: 'Limpar filtros' })).toBeEnabled();
  });

  test('Limpar filtros esvazia a busca, mostra todos os escritórios sem nova requisição e limpa a URL', async () => {
    renderAfterHome('/admin/escritorios?busca=sociedade');
    await screen.findByText('Souza Lima');
    expect(linhas()).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }));
    expect(screen.getByLabelText('Filtrar escritórios')).toHaveValue('');
    expect(linhas()).toHaveLength(3);
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/admin\/escritorios$/);
    expect((global.fetch as any).mock.calls).toHaveLength(1);
  });

  test('Limpar filtros troca a entrada do histórico: Voltar sai da lista', async () => {
    renderAfterHome('/admin/escritorios?busca=sociedade');
    await screen.findByText('Souza Lima');
    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(/^\/admin\/escritorios$/));
    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(await screen.findByText('inicio-page')).toBeInTheDocument();
  });

  test('o filtro vem da URL e sem resultado mostra o estado vazio', async () => {
    renderIt('/admin/escritorios?busca=inexistente');
    expect(await screen.findByText('Nenhum escritório encontrado.')).toBeInTheDocument();
    expect(screen.getByLabelText('Filtrar escritórios')).toHaveValue('inexistente');
  });
});
