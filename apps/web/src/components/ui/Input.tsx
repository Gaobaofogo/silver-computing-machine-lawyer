import React from 'react';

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
        <label className="block text-sm font-medium text-[var(--color-secondaryLabel)] mb-1" htmlFor={id || "input-basic"}>
          {label}
        </label>
      )}
      <input
        id={id || "input-basic"}
        type={type}
        className={`w-full rounded-[var(--radius-medium)] border border-[var(--color-quaternaryLabel)] px-3 py-2 text-sm focus:ring-2 focus:ring-[var(--color-primary)] ${className}`}
        placeholder={placeholder}
        onChange={onChange}
        value={value}
      />
    </div>
  );
};