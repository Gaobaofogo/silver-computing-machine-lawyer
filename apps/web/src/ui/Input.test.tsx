import { render, screen } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import { Input } from './Input';

describe('Input', () => {
  test('renders label and placeholder', () => {
    render(<Input label="Nome" placeholder="Digite" />);
    expect(screen.getByLabelText('Nome')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Digite')).toBeInTheDocument();
  });
});
