import React, { useState } from 'react';
import { downloadCSV, printRows, reportFilename, toCSV, EntityType } from '../lib/export';

type ExportRow = Record<string, unknown>;

interface ExportButtonsProps {
  entityType: EntityType;
  /** Linhas já em memória a exportar. Use `loadRows` em listas paginadas. */
  rows?: ExportRow[];
  /**
   * Carrega todas as linhas filtradas no momento do clique (ex.: `fetchAll` de
   * `useEntityList`), para exportar além da página visível (ADR-0012).
   */
  loadRows?: () => Promise<ExportRow[]>;
  /** Columns (in order) to include in the CSV. */
  columns: string[];
  /** Disable both buttons (e.g. while loading or when there is no data). */
  disabled?: boolean;
}

const TITLES: Record<EntityType, string> = {
  clientes: 'Clientes',
  reclamados: 'Reclamados',
  processos: 'Processos',
  movimentacoes: 'Movimentações',
};

/**
 * ExportButtons — par "Exportar CSV" + "Exportar PDF" das listas. O PDF é uma
 * tabela com as mesmas linhas do CSV, impressa pelo diálogo do navegador.
 */
export const ExportButtons: React.FC<ExportButtonsProps> = ({
  entityType,
  rows,
  loadRows,
  columns,
  disabled = false,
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

  const handleCSV = withRows((data) => downloadCSV(reportFilename(entityType, 'csv'), toCSV(data, columns)));
  const handlePDF = withRows((data) => printRows(data, columns, TITLES[entityType]));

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

      <button
        type="button"
        disabled={isDisabled}
        className="rounded-md px-3 py-1.5 text-sm font-medium text-on-primary bg-secondary hover:bg-secondary/90 disabled:opacity-60"
        onClick={handlePDF}
      >
        Exportar PDF
      </button>
      {error && <p role="alert" className="text-sm text-error">{error}</p>}
    </div>
  );
};

export default ExportButtons;
