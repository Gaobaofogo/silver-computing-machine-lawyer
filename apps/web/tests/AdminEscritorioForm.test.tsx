import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { vi } from 'vitest';
import { AdminEscritorioForm } from '../src/components/AdminEscritorioForm';

const okJson = (o: unknown, status = 201) =>
  new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });

const qc = new QueryClient({
  defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
});

const renderForm = () => render(
  <QueryClientProvider client={qc}>
    <MemoryRouter>
      <AdminEscritorioForm />
    </MemoryRouter>
  </QueryClientProvider>
);

describe('AdminEscritorioForm — máscaras e integração', () => {
  it('renderiza campos CNPJ, Telefone, Email, CEP com máscara', () => {
    renderForm();
    expect(screen.getByLabelText(/CNPJ/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Telefone/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/E-mail/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/CEP/i)).toBeInTheDocument();
    expect(screen.getByText(/Razão Social/i)).toBeInTheDocument();
    expect(screen.getByText(/Nome Fantasia/i)).toBeInTheDocument();
  });

  it('renderiza input CNPJ com máscara', () => {
    renderForm();
    const input = screen.getByLabelText(/CNPJ/i);
    fireEvent.change(input, { target: { value: '12345678000199' } });
    expect(input).toHaveValue('12.345.678/0001-99');
  });

  it('renderiza input Telefone com máscara', () => {
    renderForm();
    const input = screen.getByLabelText(/Telefone/i);
    fireEvent.change(input, { target: { value: '11987654321' } });
    expect(input).toHaveValue('(11) 98765-4321');
  });

  it('renderiza input CEP com máscara', () => {
    renderForm();
    const input = screen.getByLabelText(/CEP/i);
    fireEvent.change(input, { target: { value: '12345678' } });
    expect(input).toHaveValue('12345-678');
  });

  it('não envia payload sem CNPJ válido', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    
    renderForm();
    fireEvent.change(screen.getByLabelText(/CNPJ/i), { target: { value: 'INVALIDCNPJ' } });
    fireEvent.submit(screen.getByRole('button', { name: /Salvar/i }));
    await waitFor(() => expect(fetchMock).not.toHaveBeenCalled());
  });
});
