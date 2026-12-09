import { describe, expect, test } from 'vitest';
import { formatDate } from './format';

describe('formatDate', () => {
  test('data ISO sem hora vira dd/mm/aaaa sem deslocar o dia pelo fuso', () => {
    expect(formatDate('2026-03-01')).toBe('01/03/2026');
  });

  test('data-hora ISO mostra o dia no fuso local', () => {
    expect(formatDate('2026-11-20T15:30:00')).toBe('20/11/2026');
  });

  test('valor vazio vira travessão', () => {
    expect(formatDate(undefined)).toBe('—');
    expect(formatDate(null)).toBe('—');
    expect(formatDate('')).toBe('—');
  });

  test('texto que não é data volta como veio', () => {
    expect(formatDate('ontem')).toBe('ontem');
  });
});
