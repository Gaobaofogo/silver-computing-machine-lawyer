import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import { Modal } from '../Modal';

const renderModal = (props: Partial<React.ComponentProps<typeof Modal>> = {}) => {
  const onClose = vi.fn();
  render(
    <Modal open onClose={onClose} title="Titulo" {...props}>
      <input aria-label="Campo" />
    </Modal>,
  );
  return { onClose };
};

describe('Modal', () => {
  test('é um dialog nomeado pelo título, com o conteúdo', () => {
    renderModal();
    const dialog = screen.getByRole('dialog', { name: 'Titulo' });
    expect(dialog).toContainElement(screen.getByLabelText('Campo'));
  });

  test('não renderiza nada fechado', () => {
    renderModal({ open: false });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('mostra só o rodapé do chamador, sem Cancelar embutido', () => {
    renderModal({ footer: <button type="button">Salvar</button> });
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancelar' })).not.toBeInTheDocument();
  });

  test('sem footer não mostra botão de Cancelar', () => {
    renderModal();
    expect(screen.queryByRole('button', { name: 'Cancelar' })).not.toBeInTheDocument();
  });

  test('Escape fecha', () => {
    const { onClose } = renderModal();
    fireEvent.keyDown(screen.getByLabelText('Campo'), { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test('Escape num controle com popup aberto (aria-expanded) não fecha o modal', () => {
    const onClose = vi.fn();
    render(
      <Modal open onClose={onClose} title="Titulo">
        <input role="combobox" aria-label="Cliente" aria-expanded="true" aria-controls="lista" />
      </Modal>,
    );
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
  });

  test('Fechar (X) fecha', () => {
    const { onClose } = renderModal();
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test('Escape e Fechar não fecham com closeDisabled', () => {
    const { onClose } = renderModal({ closeDisabled: true });
    fireEvent.keyDown(screen.getByLabelText('Campo'), { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
    expect(onClose).not.toHaveBeenCalled();
  });

  test('prende o foco dentro do dialog', () => {
    render(
      <>
        <button type="button">Fora</button>
        <Modal open onClose={() => {}} title="Titulo" footer={<button type="button">Salvar</button>}>
          <input aria-label="Campo" />
        </Modal>
      </>,
    );
    const dialog = screen.getByRole('dialog');
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    const salvar = screen.getByRole('button', { name: 'Salvar' });
    salvar.focus();
    fireEvent.keyDown(salvar, { key: 'Tab' });
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    expect(document.activeElement).not.toBe(salvar);
    const first = document.activeElement as HTMLElement;
    fireEvent.keyDown(first, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(salvar);
  });

  test('cada instância tem id de título único', () => {
    render(
      <>
        <Modal open onClose={() => {}} title="Um">a</Modal>
        <Modal open onClose={() => {}} title="Dois">b</Modal>
      </>,
    );
    const ids = screen
      .getAllByRole('dialog', { hidden: true })
      .map((d) => d.getAttribute('aria-labelledby'));
    expect(ids).toHaveLength(2);
    expect(ids[0]).toBeTruthy();
    expect(ids[0]).not.toBe(ids[1]);
    expect(document.getElementById(ids[0]!)).toHaveTextContent('Um');
    expect(document.getElementById(ids[1]!)).toHaveTextContent('Dois');
  });
});
