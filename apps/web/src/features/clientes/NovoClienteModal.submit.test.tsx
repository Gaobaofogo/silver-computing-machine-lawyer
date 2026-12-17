import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { vi, beforeEach } from 'vitest';
import { NovoClienteModal } from './NovoClienteModal';
import { ToastProvider } from '../../ui/Toast';

const okJson = (o: unknown, status = 201) =>
  new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });

const renderModal = (onSuccess = () => {}) => render(
  <QueryClientProvider client={new QueryClient()}>
    <ToastProvider><NovoClienteModal onSuccess={onSuccess} onCancel={() => {}} /></ToastProvider>
  </QueryClientProvider>,
);

describe('NovoClienteModal — submit POST /clientes', () => {
  beforeEach(() => {
    global.fetch = vi.fn(() => Promise.resolve(
      okJson({ status: 'criado', cliente: { id: 'c9', nome_completo: 'Ana', cpf: '1', estado_civil: 'Solteiro', endereco: { logradouro: 'L', numero: '1', bairro: 'B', cidade: 'C', uf: 'CE', cep: '60000000' } } })
    )) as any;
  });

  test('envia POST para /clientes com body correto', async () => {
    const onSuccess = vi.fn();
    renderModal(onSuccess);
    fireEvent.change(screen.getByLabelText(/Nome Completo/i), { target: { value: 'Ana' } });
    fireEvent.change(screen.getByLabelText(/^CPF/i), { target: { value: '411.133.456-32' } });
    fireEvent.change(screen.getByLabelText(/Logradouro/i), { target: { value: 'Rua A' } });
    fireEvent.change(screen.getByLabelText(/N[úu]mero/i), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText(/Bairro/i), { target: { value: 'Centro' } });
    fireEvent.change(screen.getByLabelText(/Cidade/i), { target: { value: 'Fortaleza' } });
    fireEvent.change(screen.getByLabelText(/^UF/i), { target: { value: 'CE' } });
    fireEvent.change(screen.getByLabelText(/CEP/i), { target: { value: '60000000' } });
    fireEvent.change(screen.getByLabelText(/Estado Civil/i), { target: { value: 'Solteiro' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar' }));
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    const [url, init] = (global.fetch as any).mock.calls[0];
    expect(url).toBe('/clientes');
    expect(init.method).toBe('POST');
    const body = JSON.parse(init.body);
    expect(body.nome_completo).toBe('Ana');
    expect(body.endereco.cidade).toBe('Fortaleza');
    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
  });

  const preencherObrigatorios = (cpf: string) => {
    fireEvent.change(screen.getByLabelText(/Nome Completo/i), { target: { value: 'Ana' } });
    fireEvent.change(screen.getByLabelText(/^CPF/i), { target: { value: cpf } });
    fireEvent.change(screen.getByLabelText(/Logradouro/i), { target: { value: 'Rua A' } });
    fireEvent.change(screen.getByLabelText(/N[úu]mero/i), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText(/Bairro/i), { target: { value: 'Centro' } });
    fireEvent.change(screen.getByLabelText(/Cidade/i), { target: { value: 'Fortaleza' } });
    fireEvent.change(screen.getByLabelText(/^UF/i), { target: { value: 'CE' } });
    fireEvent.change(screen.getByLabelText(/CEP/i), { target: { value: '60000000' } });
    fireEvent.change(screen.getByLabelText(/Estado Civil/i), { target: { value: 'Solteiro' } });
  };

  test('CPF com dígito verificador inválido bloqueia o envio e mostra a mensagem', async () => {
    renderModal();
    preencherObrigatorios('41113345670');
    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar' }));
    expect(await screen.findByText('CPF inválido.')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'CPF' })).toHaveAttribute('aria-invalid', 'true');
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test('CPF válido digitado sem pontuação é enviado formatado', async () => {
    renderModal();
    preencherObrigatorios('41113345632');
    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar' }));
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    const body = JSON.parse((global.fetch as any).mock.calls[0][1].body);
    expect(body.cpf).toBe('411.133.456-32');
    expect(body.endereco.cep).toBe('60000-000');
  });
});
