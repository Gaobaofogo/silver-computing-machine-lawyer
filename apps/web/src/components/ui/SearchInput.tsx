import React from 'react';
import { controlClass } from '../../fields';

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
    className={disabled ? `${controlClass} cursor-not-allowed opacity-50` : controlClass}
    value={value}
    onChange={(e) => onChange(e.target.value)}
    disabled={disabled}
  />
);