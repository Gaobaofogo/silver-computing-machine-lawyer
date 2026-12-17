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

describe('NovoClienteModal — regression: optional fields must not cause 500', () => {
  beforeEach(() => {
    global.fetch = vi.fn(() =>
      Promise.resolve(
        okJson({
          status: 'criado',
          cliente: {
            id: 'c9',
            nome_completo: 'Ana',
            cpf: '1',
            estado_civil: 'Solteiro',
            endereco: {
              logradouro: 'L',
              numero: '1',
              bairro: 'B',
              cidade: 'C',
              uf: 'CE',
              cep: '60000000',
            },
          },
        })
      )
    ) as any;
  });

  test('envia POST com todos os campos opcionais preenchidos', async () => {
    const onSuccess = vi.fn();
    renderModal(onSuccess);

    // Fill required fields (same as existing passing test)
    fireEvent.change(screen.getByLabelText(/Nome Completo/i), { target: { value: 'Ana' } });
    fireEvent.change(screen.getByLabelText(/^CPF/i), { target: { value: '411.133.456-32' } });
    fireEvent.change(screen.getByLabelText(/Logradouro/i), { target: { value: 'Rua A' } });
    fireEvent.change(screen.getByLabelText(/N[úu]mero/i), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText(/Bairro/i), { target: { value: 'Centro' } });
    fireEvent.change(screen.getByLabelText(/Cidade/i), { target: { value: 'Fortaleza' } });
    fireEvent.change(screen.getByLabelText(/^UF/i), { target: { value: 'CE' } });
    fireEvent.change(screen.getByLabelText(/CEP/i), { target: { value: '60000000' } });
    fireEvent.change(screen.getByLabelText(/Estado Civil/i), { target: { value: 'Solteiro' } });

    // Fill optional fields
    fireEvent.change(screen.getByRole('textbox', { name: 'Telefone' }), { target: { value: '(85) 98765-4321' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Email' }), { target: { value: 'ana@exemplo.com' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Profissão' }), { target: { value: 'Advogada' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'CTPS' }), { target: { value: '12.345.678-9' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Série' }), { target: { value: '1234' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'PIS/PASEP' }), { target: { value: '123.456.789-00' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'RG' }), { target: { value: '12.345.678' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Órgão' }), { target: { value: 'SSP' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Observações' }), { target: { value: 'Cliente novo' } });

    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar' }));
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    const [url, init] = (global.fetch as any).mock.calls[0];
    expect(url).toBe('/clientes');
    expect(init.method).toBe('POST');
    const body = JSON.parse(init.body);
    expect(body.nome_completo).toBe('Ana');
    expect(body.estado_civil).toBe('Solteiro');
    expect(body.telefone).toBe('(85) 98765-4321');
    expect(body.email).toBe('ana@exemplo.com');
    expect(body.profissao).toBe('Advogada');
    expect(body.ctps).toBe('12.345.678-9');
    expect(body.serie).toBe('1234');
    expect(body.pis_pasep).toMatch(/\d/);
    expect(body.rg).toMatch(/\d/);
    expect(body.orgao).toBe('SSP');
    expect(body.observacao).toBe('Cliente novo');
    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
  });
});
