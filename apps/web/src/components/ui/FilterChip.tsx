import React from 'react';

export interface FilterChipProps {
  label: string;
  onRemove: () => void;
  removable?: boolean;
}

export const FilterChip: React.FC<FilterChipProps> = ({ label, onRemove, removable = true }) => (
  <div
    className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium text-[var(--color-primary)] bg-[var(--color-primary)]/10 border border-[var(--color-primary)]/20"
    role="button"
    aria-label={`Remover ${label}`}
    onClick={onRemove}
    style={{ cursor: removable ? 'pointer' : 'default' }}
  >
    {label}
    {removable && (
      <span className="ml-1 text-xs font-medium opacity-50 text-[var(--color-secondaryLabel)]">×</span>
    )}
  </div>
);