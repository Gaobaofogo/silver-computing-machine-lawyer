import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AdminEscritorios } from './AdminEscritorios';
import { ConfirmProvider } from './ui/useConfirm';
import { ToastProvider } from './ui/Toast';

const okJson = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });

const ESCRITORIOS = [
  { escritorio_id: 'e1', razao_social: 'Silva Advogados Ltda', nome_fantasia: 'Silva Adv', cnpj: '12.345.678/0001-90' },
];

const renderIt = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <ToastProvider>
        <ConfirmProvider>
          <MemoryRouter>
            <AdminEscritorios />
          </MemoryRouter>
        </ConfirmProvider>
      </ToastProvider>
    </QueryClientProvider>,
  );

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
