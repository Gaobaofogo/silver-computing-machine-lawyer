import { render, screen } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import { Card } from './Card';

describe('Card', () => {
  test('renders children', () => {
    render(<Card>Conteudo</Card>);
    expect(screen.getByText('Conteudo')).toBeInTheDocument();
  });
});
