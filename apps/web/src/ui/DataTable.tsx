import React from 'react';
import { Button } from './Button';
import { Skeleton } from './Skeleton';

export interface DataTableColumn<T> {
  /** Texto (ou nó) do cabeçalho; também identifica a coluna quando `key` falta. */
  header: React.ReactNode;
  cell: (row: T) => React.ReactNode;
  /** Chave React da coluna; obrigatória só quando `header` não é texto. */
  key?: string;
  className?: string;
}

export interface DataTablePagination {
  page: number;
  pageCount: number;
  total: number;
  onPageChange: (page: number) => void;
}

export interface DataTableSelection<T> {
  /** Chaves (`rowKey`) das linhas marcadas. */
  selected: ReadonlySet<string>;
  onChange: (selected: ReadonlySet<string>) => void;
  /** Nome acessível da caixa da linha (ex.: "Selecionar Ana Lima"). */
  rowLabel: (row: T) => string;
  /** As linhas na tela estão para mudar: não dá para marcar. */
  disabled?: boolean;
}

export interface DataTableProps<T> {
  /** Nome acessível da tabela (ex.: "Clientes"). */
  ariaLabel: string;
  columns: DataTableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  /** Linhas em negrito. O peso não basta: diga o motivo também em texto numa célula. */
  isEmphasized?: (row: T) => boolean;
  isLoading?: boolean;
  /** Mensagem de erro já pronta para o usuário; quando presente substitui as linhas. */
  error?: string | null;
  /** Conteúdo mostrado quando não há linhas (normalmente um `EmptyState`). */
  emptyState: React.ReactNode;
  pagination?: DataTablePagination;
  /** Uma caixa por linha e uma para a página. Marcar não abre a linha. */
  selection?: DataTableSelection<T>;
}

const SKELETON_ROWS = 5;
const cellClass = 'py-2 px-3 align-middle';

/**
 * DataTable — a tabela única das listas (ADR-0012): cabeçalho, linhas, skeleton
 * durante o carregamento, estado vazio, erro e paginação com total.
 */
export function DataTable<T>({
  ariaLabel,
  columns,
  rows,
  rowKey,
  onRowClick,
  isEmphasized,
  isLoading = false,
  error,
  emptyState,
  pagination,
  selection,
}: DataTableProps<T>) {
  const span = columns.length + (selection ? 1 : 0);
  const colKey = (c: DataTableColumn<T>, i: number) => c.key ?? (typeof c.header === 'string' ? c.header : String(i));

  let body: React.ReactNode;
  if (error) {
    body = fullWidthRow(span, <p role="alert" className="py-4 text-center text-sm text-error">{error}</p>);
  } else if (isLoading) {
    body = Array.from({ length: SKELETON_ROWS }, (_, i) => (
      <tr key={`skeleton-${i}`} className="border-b border-border">
        <td colSpan={span} className={cellClass}><Skeleton /></td>
      </tr>
    ));
  } else if (rows.length === 0) {
    body = fullWidthRow(span, emptyState);
  } else {
    body = rows.map((row) => (
      <tr
        key={rowKey(row)}
        className={`border-b border-border transition-colors ${onRowClick ? 'cursor-pointer hover:bg-surface focus:outline-none focus:bg-surface' : ''}${isEmphasized?.(row) ? ' font-semibold' : ''}`}
        {...(onRowClick && {
          tabIndex: 0,
          onClick: () => onRowClick(row),
          onKeyDown: (e: React.KeyboardEvent<HTMLTableRowElement>) => {
            if (e.key === 'Enter' && e.target === e.currentTarget) onRowClick(row);
          },
        })}
      >
        {selection && (
          // O clique em volta da caixa também não abre a linha.
          <td className={cellClass} onClick={(e) => e.stopPropagation()}>
            <input
              type="checkbox"
              className="accent-primary"
              aria-label={selection.rowLabel(row)}
              disabled={selection.disabled}
              checked={selection.selected.has(rowKey(row))}
              onChange={(e) => {
                const next = new Set(selection.selected);
                if (e.target.checked) next.add(rowKey(row));
                else next.delete(rowKey(row));
                selection.onChange(next);
              }}
            />
          </td>
        )}
        {columns.map((c, i) => (
          <td key={colKey(c, i)} className={`${cellClass} ${c.className ?? ''}`}>{c.cell(row)}</td>
        ))}
      </tr>
    ));
  }

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto rounded-lg border border-border">
        <table aria-label={ariaLabel} aria-busy={isLoading} className="w-full border-collapse bg-card text-sm text-text">
          <thead>
            <tr className="bg-surface border-b border-border">
              {selection && (
                <td className={cellClass}>
                  <PageCheckbox keys={error || isLoading ? [] : rows.map(rowKey)} selection={selection} />
                </td>
              )}
              {columns.map((c, i) => (
                <th key={colKey(c, i)} scope="col" className="text-left py-2 px-3 font-semibold text-secondary">{c.header}</th>
              ))}
            </tr>
          </thead>
          <tbody>{body}</tbody>
        </table>
      </div>
      {pagination && <Pagination {...pagination} />}
    </div>
  );
}

/** Marca e desmarca as linhas da página; mista quando só algumas estão marcadas. */
function PageCheckbox<T>({ keys, selection }: { keys: string[]; selection: DataTableSelection<T> }) {
  const marked = keys.filter((k) => selection.selected.has(k)).length;
  const all = keys.length > 0 && marked === keys.length;
  return (
    <input
      type="checkbox"
      className="accent-primary"
      aria-label="Selecionar todas as linhas da página"
      ref={(el) => { if (el) el.indeterminate = marked > 0 && !all; }}
      disabled={selection.disabled || keys.length === 0}
      checked={all}
      onChange={() => selection.onChange(new Set(all ? [] : keys))}
    />
  );
}

const fullWidthRow = (span: number, content: React.ReactNode) => (
  <tr>
    <td colSpan={span}>{content}</td>
  </tr>
);

const Pagination: React.FC<DataTablePagination> = ({ page, pageCount, total, onPageChange }) => (
  <nav aria-label="Paginação" className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
    <span>{total === 1 ? '1 registro' : `${total} registros`}</span>
    <div className="flex items-center gap-2">
      <Button type="button" variant="outline" aria-label="Página anterior" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
        Anterior
      </Button>
      <span aria-current="page">Página {page} de {pageCount}</span>
      <Button type="button" variant="outline" aria-label="Próxima página" disabled={page >= pageCount} onClick={() => onPageChange(page + 1)}>
        Próxima
      </Button>
    </div>
  </nav>
);
