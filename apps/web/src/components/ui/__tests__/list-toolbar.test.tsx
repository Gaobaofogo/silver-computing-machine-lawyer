import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import React from 'react';
import { SearchInput } from '../SearchInput';
import { FilterChip } from '../FilterChip';
import { ListToolbar } from '../ListToolbar';

describe('SearchInput', () => {
  test('renders with placeholder and aria-label', () => {
    render(<SearchInput value="" onChange={vi.fn()} placeholder="Buscar processo" ariaLabel="Buscar" />);
    const input = screen.getByPlaceholderText('Buscar processo');
    expect(input).toHaveAttribute('aria-label', 'Buscar');
  });

  test('calls onChange with typed value', () => {
    const onChange = vi.fn();
    render(<SearchInput value="" onChange={onChange} />);
    const input = screen.getByRole('textbox');
    fireEvent.change(input, { target: { value: 'abc' } });
    expect(onChange).toHaveBeenCalledWith('abc');
  });
});

describe('FilterChip', () => {
  test('renders label and calls onRemove on click', () => {
    const onRemove = vi.fn();
    render(<FilterChip label="Area: Trabalhista" onRemove={onRemove} />);
    const chip = screen.getByText('Area: Trabalhista');
    fireEvent.click(chip);
    expect(onRemove).toHaveBeenCalledTimes(1);
  });
});

describe('ListToolbar', () => {
  test('renders search input and clear filters button when no active filters', () => {
    render(
      <ListToolbar
        searchValue=""
        onSearchChange={vi.fn()}
        activeFilters={[]}
        onClearFilters={vi.fn()}
      />
    );
    expect(screen.getByPlaceholderText('Buscar')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Limpar filtros' })).toBeInTheDocument();
  });

  test('renders active filter chips and clear all button', () => {
    const clearAll = vi.fn();
    render(
      <ListToolbar
        searchValue=""
        onSearchChange={vi.fn()}
        activeFilters={[{ label: 'Area: Trabalhista', onRemove: vi.fn() }]}
        onClearFilters={clearAll}
      />
    );
    expect(screen.getByText(/Area: Trabalhista/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }));
    expect(clearAll).toHaveBeenCalledTimes(1);
  });
});
