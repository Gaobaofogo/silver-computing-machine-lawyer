import { describe, expect, test } from 'vitest';
import { colors, typography, breakpoints, components, states } from '../design-tokens';

describe('Design Tokens', () => {
  describe('Colors', () => {
    test('primary color is defined', () => {
      expect(colors.primary).toBe('#1e3a5f');
    });

    test('success color is defined', () => {
      expect(colors.success).toBe('#00CC66');
    });

    test('error color is defined', () => {
      expect(colors.error).toBe('#EF5350');
    });
  });

  test('typography base is defined', () => {
    expect(typography.base).toBe('1rem');
  });

  test('breakpoints are defined', () => {
    expect(breakpoints.sm).toBe('640px');
    expect(breakpoints.md).toBe('768px');
  });
});

describe('Components', () => {
  test('button has base style', () => {
    const baseStyle = components.button.base;
    expect(baseStyle).toContain('rounded-md');
    expect(baseStyle).toContain('px-3');
    expect(baseStyle).toContain('py-1.5');
  });

  test('button primary has correct color', () => {
    expect(components.button.primary).toContain('bg-primary');
    expect(components.button.primary).toContain('text-white');
  });
});

describe('States', () => {
  test('loading state is defined', () => {
    expect(states.loading).toBe('animate-pulse');
  });
});