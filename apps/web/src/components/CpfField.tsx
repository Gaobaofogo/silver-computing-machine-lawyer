import React from 'react';
import { Control, Controller } from 'react-hook-form';
import { formatCpf, formatRg } from '../lib/masks';
import { validarCpf } from '../lib/validators';

interface CpfFieldProps {
  name: string;
  control: any;
  label?: string;
  error?: string;
  required?: boolean;
}

export const CpfField: React.FC<CpfFieldProps> = ({ name, control, label = 'CPF', error, required = false }) => {
  const onChange = (value: string) => {
    const formatted = formatCpf(value);
    return formatted;
  };

  return (
    <div className="space-y-2">
      <label htmlFor={name}>{label} {required && <span className="text-error ml-1">*</span>}</label>
      <Controller
        control={control}
        name={name}
        render={({ field }) => {
          const value = field.value ?? '';
          const masked = formatCpf(value);
          const isValid = value && validarCpf(value).valid;

          return (
            <input
              id={name}
              type="text"
              aria-label={`${label} do cliente`}
              placeholder="000.000.000-XX"
              className="w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary"
              value={masked}
              onChange={(e) => {
                const digits = e.target.value.replace(/\D/g, '');
                if (digits.length <= 11) {
                  field.onChange(formatCpf(e.target.value));
                }
              }}
            />
          );
        }}
      />
      {error && <p role="alert" className="text-error text-sm">{error}</p>}
    </div>
  );
};