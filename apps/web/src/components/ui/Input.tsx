import React from 'react';
import { controlClass } from '../../fields';

/** Input avulso para buscas e filtros, fora de formulários; em formulários use `Field` (src/fields). */

export interface InputProps {
  id?: string;
  label?: string;
  placeholder?: string;
  type?: string;
  className?: string;
  onChange?: (e: React.ChangeEvent<HTMLInputElement>) => void;
  value?: string;
}

export const Input: React.FC<InputProps> = ({
  id,
  label = '',
  placeholder = '',
  type = 'text',
  className = '',
  onChange,
  value,
}) => {
  return (
    <div className="space-y-1">
      {label && (
        <label className="block text-sm font-medium text-muted mb-1" htmlFor={id || "input-basic"}>
          {label}
        </label>
      )}
      <input
        id={id || "input-basic"}
        type={type}
        className={className ? `${controlClass} ${className}` : controlClass}
        placeholder={placeholder}
        onChange={onChange}
        value={value}
      />
    </div>
  );
};