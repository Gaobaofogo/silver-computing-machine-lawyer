import { render, screen } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import { Skeleton } from './Skeleton';

describe('Skeleton', () => {
  test('renders with aria-busy', () => {
    render(<Skeleton />);
    expect(screen.getByTestId('skeleton')).toHaveAttribute('aria-busy', 'true');
  });
});
