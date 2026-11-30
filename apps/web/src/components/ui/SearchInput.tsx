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
    className={`w-full rounded px-3 py-2 border ${disabled ? 'border-slate-300' : 'border-border'} text-sm ${
      disabled ? 'text-slate-400' : ''
    } ${disabled ? 'cursor-not-allowed' : ''} ${disabled ? 'opacity-50' : ''}`}
    value={value}
    onChange={(e) => onChange(e.target.value)}
    disabled={disabled}
  />
);