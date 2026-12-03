import React from 'react';
import { Control, Controller } from 'react-hook-form';
import { validarEmail } from '../lib/validators';

interface EmailFieldProps {
  name: string;
  control: any;
  label?: string;
  error?: string;
  required?: boolean;
}

export const EmailField: React.FC<EmailFieldProps> = ({ name, control, label = 'E-mail', error, required = false }) => {
  return (
    <div className="space-y-2">
      <label htmlFor={name}>{label} {required && <span className="text-red-500 ml-1">*</span>}</label>
      <Controller
        control={control}
        name={name}
        render={({ field }) => {
          const value = field.value ?? '';
          
          return (
            <input
              id={name}
              type="email"
              aria-label="E-mail do Cliente"
              placeholder="exemplo@dominio.com"
              className="w-full px-3 py-2 border rounded"
              value={value}
              onChange={(e) => {
                field.onChange(e.target.value);
              }}
            />
          );
        }}
      />
      {error && <p role="alert" className="text-red-600 text-sm">{error}</p>}
    </div>
  );
};