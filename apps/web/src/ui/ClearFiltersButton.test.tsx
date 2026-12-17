import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import { ClearFiltersButton } from './ClearFiltersButton';

describe('ClearFiltersButton', () => {
  test('limpa sem enviar o formulário de filtros em volta', () => {
    const onClick = vi.fn();
    const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault());
    render(
      <form aria-label="Filtros" onSubmit={onSubmit}>
        <input aria-label="Nome" />
        <ClearFiltersButton onClick={onClick} />
      </form>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }));

    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
