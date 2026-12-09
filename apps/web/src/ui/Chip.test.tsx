import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import { Chip } from './Chip';

describe('Chip', () => {
  test('renders label and optional onRemove', () => {
    const onRemove = vi.fn();
    render(<Chip label="Filtro" onRemove={onRemove} />);
    expect(screen.getByText('Filtro')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Remover Filtro' }));
    expect(onRemove).toHaveBeenCalledTimes(1);
  });
});
