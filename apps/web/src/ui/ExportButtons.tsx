import React, { useState } from 'react';
import { downloadCSV, printRows, reportFilename, toCSV } from '../lib/export';

type ExportRow = Record<string, unknown>;

interface ExportButtonsProps {
  /** Título impresso no topo do PDF (ex.: "Clientes"). */
  title: string;
  /** Trecho do nome do arquivo CSV: `relatorio-<fileSlug>-<data>.csv`. */
  fileSlug: string;
  /** Linhas já em memória a exportar. Use `loadRows` em listas paginadas. */
  rows?: ExportRow[];
  /**
   * Carrega todas as linhas filtradas no momento do clique (ex.: `fetchAll` de
   * `useEntityList`), para exportar além da página visível (ADR-0012).
   */
  loadRows?: () => Promise<ExportRow[]>;
  /** Columns (in order) to include in the CSV. */
  columns: string[];
  /** Disable the export buttons (e.g. while loading or when there is no data). */
  disabled?: boolean;
  /** Mostra o botão "Exportar PDF" (padrão `true`); `false` deixa só o CSV. */
  showPdf?: boolean;
}

/**
 * ExportButtons — "Exportar CSV" e, salvo `showPdf={false}`, "Exportar PDF"
 * das listas. O PDF é uma tabela com as mesmas linhas do CSV, impressa pelo
 * diálogo do navegador.
 */
export const ExportButtons: React.FC<ExportButtonsProps> = ({
  title,
  fileSlug,
  rows,
  loadRows,
  columns,
  disabled = false,
  showPdf = true,
}) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isDisabled = disabled || busy || (!loadRows && (rows ?? []).length === 0);

  const withRows = (action: (data: ExportRow[]) => void) => async () => {
    setError(null);
    setBusy(true);
    try {
      const data = loadRows ? await loadRows() : rows ?? [];
      if (data.length > 0) action(data);
    } catch {
      setError('Não foi possível exportar. Tente novamente.');
    } finally {
      setBusy(false);
    }
  };

  const handleCSV = withRows((data) => downloadCSV(reportFilename(fileSlug, 'csv'), toCSV(data, columns)));
  const handlePDF = withRows((data) => printRows(data, columns, title));

  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Exportar resultados" aria-busy={busy}>
      <button
        type="button"
        disabled={isDisabled}
        className="rounded-md px-3 py-1.5 text-sm font-medium text-on-primary bg-primary hover:bg-primary/90 disabled:opacity-60"
        onClick={handleCSV}
      >
        Exportar CSV
      </button>

      {showPdf && (
        <button
          type="button"
          disabled={isDisabled}
          className="rounded-md px-3 py-1.5 text-sm font-medium text-on-primary bg-secondary hover:bg-secondary/90 disabled:opacity-60"
          onClick={handlePDF}
        >
          Exportar PDF
        </button>
      )}
      {error && <p role="alert" className="text-sm text-error">{error}</p>}
    </div>
  );
};

export default ExportButtons;
