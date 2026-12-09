import React from 'react';

export interface ChipProps {
  label: string;
  onRemove?: () => void;
}

export const Chip: React.FC<ChipProps> = ({ label, onRemove }) => (
  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-sm font-medium text-primary bg-primary/10 border border-primary/20">
    {label}
    {onRemove && (
      <button
        onClick={onRemove}
        aria-label={`Remover ${label}`}
        className="ml-1.5 text-xs text-muted hover:text-text"
      >
        ×
      </button>
    )}
  </span>
);