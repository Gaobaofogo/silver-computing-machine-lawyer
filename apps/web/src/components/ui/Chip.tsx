import React from 'react';

export interface ChipProps {
  label: string;
  onRemove?: () => void;
}

export const Chip: React.FC<ChipProps> = ({ label, onRemove }) => (
  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-sm font-medium text-[var(--color-primary)] bg-[var(--color-primary)]/10 border border-[var(--color-primary)]/20">
    {label}
    {onRemove && (
      <button
        onClick={onRemove}
        aria-label={`Remover ${label}`}
        className="ml-1.5 text-xs text-[var(--color-secondaryLabel)] hover:text-text"
      >
        ×
      </button>
    )}
  </span>
);