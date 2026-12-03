import React from 'react';
import { Control, Controller } from 'react-hook-form';
import { formatTelefone } from '../lib/masks';
import { validarTelefone } from '../lib/validators';

interface TelefoneFieldProps {
  name: string;
  control: any;
  label?: string;
  error?: string;
  required?: boolean;
}

export const TelefoneField: React.FC<TelefoneFieldProps> = ({ name, control, label = 'Telefone', error, required = false }) => {
  return (
    <div className="space-y-2">
      <label htmlFor={name}>{label} {required && <span className="text-error ml-1">*</span>}</label>
      <Controller
        control={control}
        name={name}
        render={({ field }) => {
          const value = field.value ?? '';
          const formatted = formatTelefone(value);
          const isValid = validarTelefone(value).valid;
          
          return (
            <input
              id={name}
              type="tel"
              aria-label="Telefone do Cliente"
              placeholder="(XX) XXXX-XXXX"
              className="w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary"
              value={formatted}
              onChange={(e) => {
                field.onChange(formatTelefone(e.target.value));
              }}
            />
          );
        }}
      />
      {error && <p role="alert" className="text-error text-sm">{error}</p>}
    </div>
  );
};