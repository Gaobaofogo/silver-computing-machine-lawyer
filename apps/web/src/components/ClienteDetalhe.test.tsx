import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { vi, beforeEach } from 'vitest';
import { ClienteDetalhe } from './ClienteDetalhe';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
const renderWithQc = (ui: React.ReactElement) => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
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
