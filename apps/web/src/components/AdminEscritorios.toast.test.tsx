import React from 'react';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { vi, beforeEach, afterEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AdminEscritorios } from './AdminEscritorios';
import { ToastProvider } from './ui/Toast';

const okJson = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });

const ESCRITORIOS = [
  { escritorio_id: 'e1', razao_social: 'Alfa Advocacia Ltda', nome_fantasia: 'Alfa', cnpj: '11.222.333/0001-81' },
];

let deleteResponse: () => Response;

const renderIt = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
    <ToastProvider>
      <MemoryRouter><AdminEscritorios /></MemoryRouter>
    </ToastProvider>
  </QueryClientProvider>
);

const notifications = () => screen.getByRole('region', { name: /Notificações/ });

const excluirAlfa = async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'Excluir' }));
};

describe('AdminEscritorios — avisos de exclusão', () => {
  beforeEach(() => {
    deleteResponse = () => okJson({ status: 'excluido' });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    global.fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'DELETE') return Promise.resolve(deleteResponse());
      if (String(input) === '/escritorios') return Promise.resolve(okJson({ status: 'listado', escritorios: ESCRITORIOS }));
      return Promise.resolve(okJson({ detail: 'nf' }, 404));
    }) as any;
  });
  afterEach(() => { vi.restoreAllMocks(); });

  test('exclusão bem-sucedida mostra aviso de sucesso', async () => {
    renderIt();
    await excluirAlfa();
    expect(await within(notifications()).findByText('Escritório excluído.')).toBeInTheDocument();
  });

  test('erro ao excluir mostra aviso de erro sem alert()', async () => {
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});
    deleteResponse = () => okJson({ detail: 'escritório possui vínculos' }, 409);
    renderIt();
    await excluirAlfa();
    expect(await within(notifications()).findByText('escritório possui vínculos')).toBeInTheDocument();
    expect(alertSpy).not.toHaveBeenCalled();
  });
});
