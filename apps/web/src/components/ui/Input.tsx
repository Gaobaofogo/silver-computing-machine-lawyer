import React from 'react';

export interface InputProps {
  label?: string;
  placeholder?: string;
  type?: string;
  className?: string;
  onChange?: (e: React.ChangeEvent) => void;
  value?: string;
}

export const Input: React.FC<InputProps> = ({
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
        <label className="block text-sm font-medium text-secondary mb-1" htmlFor="input-basic">
          {label}
        </label>
      )}
      <input
        id="input-basic"
        type={type}
        className={`w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary ${className}`}
        placeholder={placeholder}
        onChange={onChange}
        value={value}
      />
    </div>
  );
};