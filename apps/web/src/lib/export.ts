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

/** Build a filename-safe slug from a name (e.g. an entity) + date. */
export function reportFilename(entity: string, ext: 'csv' | 'pdf'): string {
  const date = new Date().toISOString().slice(0, 10);
  return `relatorio-${entity}-${date}.${ext}`;
}

/**
 * Imprime (PDF pelo diálogo do navegador) uma tabela com as linhas dadas em vez
 * da tela atual: assim a exportação inclui todas as linhas filtradas, não só a
 * página visível (ADR-0012). A tabela só aparece na impressão (ver `index.css`)
 * e é removida no `afterprint`.
 */
export function printRows(rows: Array<Record<string, unknown>>, columns: string[], title: string): void {
  const container = document.createElement('div');
  container.setAttribute('data-print-export', '');
  const heading = document.createElement('h1');
  heading.textContent = title;
  const table = document.createElement('table');
  const headRow = table.createTHead().insertRow();
  for (const c of columns) {
    const th = document.createElement('th');
    th.textContent = c;
    headRow.appendChild(th);
  }
  const body = table.createTBody();
  for (const row of rows) {
    const tr = body.insertRow();
    for (const c of columns) tr.insertCell().textContent = String(row[c] ?? '');
  }
  container.append(heading, table);
  document.body.appendChild(container);
  document.body.classList.add('print-export-active');

  const cleanup = () => {
    container.remove();
    document.body.classList.remove('print-export-active');
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  window.print();
}