/**
 * Export utilities for reports (ticket 08).
 * CSV generation + browser print-based PDF (via @media print CSS).
 */

export type EntityType = 'processos' | 'clientes' | 'reclamados' | 'movimentacoes';

/** Convert an array of objects to a CSV string with headers. */
export function toCSV<T extends Record<string, unknown>>(rows: T[], columns: string[]): string {
  if (rows.length === 0) return '';
  const header = columns.join(',');
  const body = rows
    .map((row) => columns.map((c) => escapeCSV(String(row[c] ?? ''))).join(','))
    .join('\n');
  return `${header}\n${body}`;
}

function escapeCSV(value: string): string {
  if (value.includes(',') || value.includes('"') || value.includes('\n')) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/** Trigger a browser download of the CSV content as a file. */
export function downloadCSV(filename: string, csv: string): void {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/** Trigger browser print dialog for PDF generation (uses @media print CSS). */
export function printReport(): void {
  window.print();
}

/** Build a filename-safe slug from entity + date. */
export function reportFilename(entity: EntityType, ext: 'csv' | 'pdf'): string {
  const date = new Date().toISOString().slice(0, 10);
  return `relatorio-${entity}-${date}.${ext}`;
}