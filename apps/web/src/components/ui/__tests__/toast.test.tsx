import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import React from 'react';
import { ToastProvider, useToast } from '../Toast';

const Trigger: React.FC = () => {
  const toast = useToast();
  return (
    <>
      <button onClick={() => toast.success('Processo salvo.')}>sucesso</button>
      <button onClick={() => toast.error('Erro ao salvar processo.')}>erro</button>
    </>
  );
};

const notifications = () => screen.getByRole('region', { name: /Notificações/ });

describe('Toast', () => {
  test('success shows a notice that dismisses itself', async () => {
    render(<ToastProvider duration={50}><Trigger /></ToastProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'sucesso' }));
    const notice = await within(notifications()).findByText('Processo salvo.');
    expect(notice.closest('[data-tone]')).toHaveAttribute('data-tone', 'success');
    await waitFor(() => expect(within(notifications()).queryByText('Processo salvo.')).not.toBeInTheDocument());
  });

  test('error shows an error notice that can be closed', async () => {
    render(<ToastProvider duration={60_000}><Trigger /></ToastProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'erro' }));
    const notice = await within(notifications()).findByText('Erro ao salvar processo.');
    expect(notice.closest('[data-tone]')).toHaveAttribute('data-tone', 'error');
    fireEvent.click(within(notifications()).getByRole('button', { name: 'Fechar' }));
    await waitFor(() => expect(within(notifications()).queryByText('Erro ao salvar processo.')).not.toBeInTheDocument());
  });

  test('several notices stack', async () => {
    render(<ToastProvider duration={60_000}><Trigger /></ToastProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'sucesso' }));
    fireEvent.click(screen.getByRole('button', { name: 'erro' }));
    expect(await within(notifications()).findByText('Processo salvo.')).toBeInTheDocument();
    expect(within(notifications()).getByText('Erro ao salvar processo.')).toBeInTheDocument();
  });

  test('useToast outside the provider fails loudly', () => {
    const spy = console.error;
    console.error = () => {};
    try {
      expect(() => render(<Trigger />)).toThrow(/ToastProvider/);
    } finally {
      console.error = spy;
    }
  });
});
