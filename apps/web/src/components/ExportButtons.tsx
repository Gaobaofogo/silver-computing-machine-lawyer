import React from 'react';
import { downloadCSV, printReport, reportFilename, toCSV, EntityType } from '../lib/export';

interface ExportButtonsProps {
  entityType: EntityType;
  /** Current filtered rows currently displayed on the list page. */
  rows: Array<Record<string, unknown>>;
  /** Columns (in order) to include in the CSV. */
  columns: string[];
  /** Disable both buttons (e.g. while loading or when there is no data). */
  disabled?: boolean;
}

/**
 * ExportButtons — "Exportar CSV" + "Exportar PDF" pair for list pages (ticket 08).
 * CSV exports the current filtered results; PDF uses the browser print dialog
 * styled via @media print.
 */
export const ExportButtons: React.FC<ExportButtonsProps> = ({
  entityType,
  rows,
  columns,
  disabled = false,
}) => {
  const isEmpty = rows.length === 0;
  const isDisabled = disabled || isEmpty;

  const handleCSV = () => {
    const csv = toCSV(rows, columns);
    if (csv) downloadCSV(reportFilename(entityType, 'csv'), csv);
  };

  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Exportar resultados">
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
        onClick={printReport}
      >
        Exportar PDF
      </button>
    </div>
  );
};

export default ExportButtons;