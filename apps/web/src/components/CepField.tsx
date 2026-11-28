import React from 'react';
import { Control, Controller } from 'react-hook-form';
import { formatCep } from '../lib/masks';
import { validarCep } from '../lib/validators';

interface CepFieldProps {
  name: string;
  control: any;
  label?: string;
  error?: string;
  required?: boolean;
}

export const CepField: React.FC<CepFieldProps> = ({ name, control, label = 'CEP', error, required = false }) => {
  return (
    <div className="space-y-2">
      <label htmlFor={name}>{label} {required && <span className="text-red-500 ml-1">*</span>}</label>
      <Controller
        control={control}
        name={name}
        render={({ field }) => {
          const value = field.value ?? '';
          const formatted = formatCep(value);
          const isValid = validarCep(value).valid;
          
          return (
            <input
              id={name}
              type="text"
              aria-label="CEP do Cliente"
              placeholder="00000-000"
              className="w-full px-3 py-2 border rounded"
              value={formatted}
              maxLength={9}
              onChange={(e) => {
                field.onChange(formatCep(e.target.value));
              }}
            />
          );
        }}
      />
      {error && <p role="alert" className="text-red-600 text-sm">{error}</p>}
    </div>
  );
};