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
    className={`w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary ${disabled ? 'border-surface' : 'text-muted'} ${disabled ? 'text-muted cursor-not-allowed opacity-50' : ''}`}
    value={value}
    onChange={(e) => onChange(e.target.value)}
    disabled={disabled}
  />
);