import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { vi, beforeEach } from 'vitest';
import { ReclamadoDetalhe } from './ReclamadoDetalhe';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
const renderWithQc = (ui: React.ReactElement) => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
};


const okJson = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });

const RECLAMADO = {
  id: 'r1', tipo: 'pf', cpf: '***.***.***-00', estado_civil: 'Solteiro',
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
