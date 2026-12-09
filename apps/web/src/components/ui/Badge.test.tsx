import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import { Badge, type BadgeTone } from './Badge';

describe('Badge', () => {
  test('renderiza o rótulo', () => {
    render(<Badge tone="success">Ativo</Badge>);
    expect(screen.getByText('Ativo')).toBeInTheDocument();
  });

  test.each<[BadgeTone, string]>([
    ['success', 'text-success'],
    ['warning', 'text-warning'],
    ['danger', 'text-error'],
    ['info', 'text-info'],
    ['neutral', 'text-muted'],
  ])('tom %s usa a cor do tema %s', (tone, colour) => {
    render(<Badge tone={tone}>rótulo</Badge>);
    const badge = screen.getByText('rótulo');
    expect(badge).toHaveAttribute('data-tone', tone);
    expect(badge.className).toContain(colour);
  });

  test('tom padrão é neutral', () => {
    render(<Badge>Sem status</Badge>);
    expect(screen.getByText('Sem status')).toHaveAttribute('data-tone', 'neutral');
  });
});
