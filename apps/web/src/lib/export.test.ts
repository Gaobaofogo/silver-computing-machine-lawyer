import { describe, expect, test } from 'vitest';
import { toCSV, reportFilename } from './export';

describe('export helpers', () => {
  test('toCSV builds header + rows', () => {
    const csv = toCSV([{ a: 'x', b: 'y' }], ['a', 'b']);
    expect(csv).toBe('a,b\nx,y');
  });

  test('toCSV escapes commas and quotes', () => {
    const csv = toCSV([{ a: 'x,y', b: 'he said "hi"' }], ['a', 'b']);
    expect(csv).toBe('a,b\n"x,y","he said ""hi"""');
  });

  test('reportFilename includes entity and csv extension', () => {
    expect(reportFilename('processos', 'csv')).toMatch(/^relatorio-processos-\d{4}-\d{2}-\d{2}\.csv$/);
  });
});
