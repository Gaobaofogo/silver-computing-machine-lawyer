import React from 'react';

export interface SearchInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  disabled?: boolean;
}

export const SearchInput: React.FC<SearchInputProps> = ({ value, onChange, placeholder = 'Buscar', ariaLabel = 'Buscar', disabled = false }) => (
  <input
    type="text"
    placeholder={placeholder}
    aria-label={ariaLabel}
    className={`w-full rounded-[var(--radius-medium)] border border-[var(--color-quaternaryLabel)] px-3 py-2 text-sm focus:ring-2 focus:ring-[var(--color-primary)] ${disabled ? 'border-[var(--color-systemFill)]' : 'text-[var(--color-secondaryLabel)]'} ${disabled ? 'text-[var(--color-secondaryLabel)] cursor-not-allowed opacity-50' : ''}`}
    value={value}
    onChange={(e) => onChange(e.target.value)}
    disabled={disabled}
  />
);