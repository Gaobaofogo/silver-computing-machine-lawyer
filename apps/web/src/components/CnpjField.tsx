import React from 'react';
import { Control, Controller } from 'react-hook-form';
import { formatCnpj, formatRg } from '../lib/masks';
import { validarCnpj } from '../lib/validators';

interface CnpjFieldProps {
  name: string;
  control: any;
  label?: string;
  error?: string;
  required?: boolean;
}

export const CnpjField: React.FC<CnpjFieldProps> = ({ name, control, label = 'CNPJ', error, required = false }) => {
  const onChange = (value: string) => {
    const formatted = formatCnpj(value);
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
          const formatted = formatCnpj(value);
          const isValid = value && validarCnpj(value).valid;
          
          return (
            <input
              id={name}
              type="text"
              aria-label="CNPJ do Cliente"
              placeholder="00.000.000/0000-00"
              className="w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary"
              value={formatted}
              onChange={(e) => {
                field.onChange(formatCnpj(e.target.value));
              }}
            />
          );
        }}
      />
      {error && <p role="alert" className="text-error text-sm">{error}</p>}
    </div>
  );
};