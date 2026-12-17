import React, { useState } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import { ConfirmProvider, useConfirm, type ConfirmOptions } from './useConfirm';

const Harness: React.FC<{ options: ConfirmOptions }> = ({ options }) => {
  const confirm = useConfirm();
  const [result, setResult] = useState<string>('pendente');
  return (
    <>
      <button type="button" onClick={async () => setResult(String(await confirm(options)))}>Abrir</button>
      <output aria-label="resultado">{result}</output>
    </>
  );
};

const renderHarness = (options: ConfirmOptions) => {
  render(
    <ConfirmProvider>
      <Harness options={options} />
    </ConfirmProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Abrir' }));
};

const resultado = () => screen.getByLabelText('resultado');

describe('useConfirm', () => {
  test('mostra um alertdialog com título e descrição', async () => {
    renderHarness({ title: 'Excluir processo?', description: 'Não pode ser desfeito.' });
    const dialog = await screen.findByRole('alertdialog', { name: 'Excluir processo?' });
    expect(dialog).toHaveTextContent('Não pode ser desfeito.');
  });

  test('resolve true ao confirmar', async () => {
    renderHarness({ title: 'Remover vínculo?', confirmLabel: 'Remover' });
    fireEvent.click(await screen.findByRole('button', { name: 'Remover' }));
    await waitFor(() => expect(resultado()).toHaveTextContent('true'));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  test('resolve false ao cancelar', async () => {
    renderHarness({ title: 'Remover vínculo?' });
    fireEvent.click(await screen.findByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(resultado()).toHaveTextContent('false'));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  test('resolve false com Escape', async () => {
    renderHarness({ title: 'Remover vínculo?' });
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.keyDown(dialog, { key: 'Escape' });
    await waitFor(() => expect(resultado()).toHaveTextContent('false'));
  });

  test('resolve false quando o provider sai da tela com o diálogo aberto', async () => {
    let resposta: Promise<boolean> | undefined;
    const Pede: React.FC = () => {
      const confirm = useConfirm();
      return <button type="button" onClick={() => { resposta = confirm({ title: 'Remover vínculo?' }); }}>Abrir</button>;
    };
    const { unmount } = render(<ConfirmProvider><Pede /></ConfirmProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Abrir' }));
    await screen.findByRole('alertdialog');
    unmount();
    expect(await Promise.race([resposta, new Promise((r) => { setTimeout(() => r('pendente'), 50); })])).toBe(false);
  });

  test('rótulo padrão de confirmação é Confirmar', async () => {
    renderHarness({ title: 'Continuar?' });
    expect(await screen.findByRole('button', { name: 'Confirmar' })).toBeInTheDocument();
  });

  test('estilo destrutivo pinta a ação de confirmação com a cor de erro', async () => {
    renderHarness({ title: 'Excluir?', confirmLabel: 'Excluir', destructive: true });
    expect((await screen.findByRole('button', { name: 'Excluir' })).className).toMatch(/\bbg-error\b/);
  });

  test('foco inicial vai para Cancelar (ação segura)', async () => {
    renderHarness({ title: 'Excluir?', confirmLabel: 'Excluir', destructive: true });
    const cancelar = await screen.findByRole('button', { name: 'Cancelar' });
    await waitFor(() => expect(document.activeElement).toBe(cancelar));
  });

  test('fora do ConfirmProvider lança erro claro', () => {
    const Bare = () => {
      useConfirm();
      return null;
    };
    const spy = console.error;
    console.error = () => {};
    try {
      expect(() => act(() => { render(<Bare />); })).toThrow(/ConfirmProvider/);
    } finally {
      console.error = spy;
    }
  });
});
