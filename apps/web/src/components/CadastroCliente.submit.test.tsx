import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi, beforeEach } from 'vitest';
import { CadastroCliente } from './CadastroCliente';
import { ToastProvider } from './ui/Toast';

const okJson = (o: unknown, status = 201) =>
  new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });

describe('CadastroCliente — submit POST /clientes', () => {
  beforeEach(() => {
    global.fetch = vi.fn(() => Promise.resolve(
      okJson({ status: 'criado', cliente: { id: 'c9', nome_completo: 'Ana', cpf: '1', estado_civil: 'Solteiro', endereco: { logradouro: 'L', numero: '1', bairro: 'B', cidade: 'C', uf: 'CE', cep: '60000000' } } })
    )) as any;
  });

  test('envia POST para /clientes com body correto', async () => {
    const onCreated = vi.fn();
    render(<ToastProvider><MemoryRouter><CadastroCliente onCreated={onCreated} /></MemoryRouter></ToastProvider>);
    fireEvent.change(screen.getByLabelText(/Nome Completo/i), { target: { value: 'Ana' } });
    fireEvent.change(screen.getByLabelText(/CPF do Cliente/i), { target: { value: '411.133.456-70' } });
    fireEvent.change(screen.getByLabelText(/Logradouro/i), { target: { value: 'Rua A' } });
    fireEvent.change(screen.getByLabelText(/Numero/i), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText(/Bairro/i), { target: { value: 'Centro' } });
    fireEvent.change(screen.getByLabelText(/Cidade/i), { target: { value: 'Fortaleza' } });
    fireEvent.change(screen.getByLabelText(/^UF/i), { target: { value: 'CE' } });
    fireEvent.change(screen.getByLabelText(/CEP/i), { target: { value: '60000000' } });
    fireEvent.change(screen.getByLabelText(/Estado Civil/i), { target: { value: 'Solteiro' } });
    fireEvent.click(screen.getByRole('button', { name: /Cadastrar Cliente/i }));
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    const [url, init] = (global.fetch as any).mock.calls[0];
    expect(url).toBe('/clientes');
    expect(init.method).toBe('POST');
    const body = JSON.parse(init.body);
    expect(body.nome_completo).toBe('Ana');
    expect(body.endereco.cidade).toBe('Fortaleza');
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith(expect.objectContaining({ id: 'c9' })));
  });
});
