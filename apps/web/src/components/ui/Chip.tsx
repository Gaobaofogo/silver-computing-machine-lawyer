import React from 'react';

export interface ChipProps {
  label: string;
  onRemove?: () => void;
}

export const Chip: React.FC<ChipProps> = ({ label, onRemove }) => (
  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-sm font-medium text-white bg-muted">
    {label}
    {onRemove && (
      <button
        onClick={onRemove}
        aria-label={`Remover ${label}`}
        className="ml-1.5 text-xs text-white hover:text-text/80"
      >
        ×
      </button>
    )}
  </span>
);