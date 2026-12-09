import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { ExportButtons } from './ExportButtons';

const ROWS = [
  { nome: 'Ana Lima', cidade: 'Fortaleza' },
  { nome: 'Bruno Reis', cidade: 'Natal' },
];
const COLUMNS = ['nome', 'cidade'];

describe('ExportButtons com loadRows', () => {
  let blobs: Blob[];
  let downloads: string[];
  beforeEach(() => {
    blobs = [];
    downloads = [];
    (URL as any).createObjectURL = vi.fn((b: Blob) => { blobs.push(b); return 'blob:fake'; });
    (URL as any).revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download);
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  test('CSV exporta todas as linhas devolvidas por loadRows', async () => {
    const loadRows = vi.fn(() => Promise.resolve(ROWS));
    render(<ExportButtons title="Lista de teste" fileSlug="teste" loadRows={loadRows} columns={COLUMNS} />);
    fireEvent.click(screen.getByRole('button', { name: 'Exportar CSV' }));
    await waitFor(() => expect(blobs).toHaveLength(1));
    expect(loadRows).toHaveBeenCalledTimes(1);
    const text = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.readAsText(blobs[0]);
    });
    expect(text).toBe('nome,cidade\nAna Lima,Fortaleza\nBruno Reis,Natal');
    expect(downloads).toHaveLength(1);
    expect(downloads[0]).toMatch(/^relatorio-teste-\d{4}-\d{2}-\d{2}\.csv$/);
  });

  test('PDF imprime uma tabela com todas as linhas devolvidas por loadRows', async () => {
    let printed = '';
    vi.spyOn(window, 'print').mockImplementation(() => {
      printed = document.querySelector('[data-print-export]')?.textContent ?? '';
    });
    render(<ExportButtons title="Lista de teste" fileSlug="teste" loadRows={() => Promise.resolve(ROWS)} columns={COLUMNS} />);
    fireEvent.click(screen.getByRole('button', { name: 'Exportar PDF' }));
    await waitFor(() => expect(window.print).toHaveBeenCalledTimes(1));
    expect(printed).toContain('Lista de teste');
    expect(printed).toContain('Ana Lima');
    expect(printed).toContain('Bruno Reis');
    expect(printed).toContain('Natal');
    window.dispatchEvent(new Event('afterprint'));
    expect(document.querySelector('[data-print-export]')).toBeNull();
  });

  test('falha ao carregar as linhas mostra erro e não baixa', async () => {
    render(<ExportButtons title="Lista de teste" fileSlug="teste" loadRows={() => Promise.reject(new Error('x'))} columns={COLUMNS} />);
    fireEvent.click(screen.getByRole('button', { name: 'Exportar CSV' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível exportar');
    expect(blobs).toHaveLength(0);
  });
});
