import React from 'react';
import { Control, Controller } from 'react-hook-form';
import { formatCpt } from '../lib/masks';
import { validarCpt } from '../lib/validators';

interface CptFieldProps {
  name: string;
  control: any;
  label?: string;
  error?: string;
  required?: boolean;
}

export const CptField: React.FC<CptFieldProps> = ({ name, control, label = 'CTPS', error, required = false }) => {
  return (
    <div className="space-y-2">
      <label htmlFor={name}>{label} {required && <span className="text-red-500 ml-1">*</span>}</label>
      <Controller
        control={control}
        name={name}
        render={({ field }) => {
          const value = field.value ?? '';
          const formatted = formatCpt(value);
          const isValid = validarCpt(value).valid;
          
          return (
            <input
              id={name}
              type="text"
              aria-label="CTPS do Cliente"
              placeholder="ex: 12.345.678-9"
              className="w-full px-3 py-2 border rounded"
              value={formatted}
              onChange={(e) => {
                field.onChange(formatCpt(e.target.value));
              }}
            />
          );
        }}
      />
      {error && <p role="alert" className="text-red-600 text-sm">{error}</p>}
    </div>
  );
};