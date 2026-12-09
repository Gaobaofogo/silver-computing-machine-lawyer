import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import { EmptyState } from './EmptyState';

describe('EmptyState', () => {
  test('mostra título, descrição e a ação, sem emoji', () => {
    const onAction = vi.fn();
    const { container } = render(
      <EmptyState
        title="Nenhum cliente encontrado"
        description="Cadastre o primeiro cliente"
        actionLabel="Novo cliente"
        onAction={onAction}
      />,
    );

    expect(screen.getByRole('heading', { name: 'Nenhum cliente encontrado' })).toBeInTheDocument();
    expect(screen.getByText('Cadastre o primeiro cliente')).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/\p{Extended_Pictographic}/u);

    fireEvent.click(screen.getByRole('button', { name: 'Novo cliente' }));
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  test('sem onAction não renderiza botão, mesmo com actionLabel', () => {
    render(<EmptyState title="Nada aqui" actionLabel="Novo cliente" />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  test('a ação é um botão que não submete o formulário em volta', () => {
    const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <EmptyState title="Nada aqui" actionLabel="Limpar filtros" onAction={() => {}} />
      </form>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }));
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
