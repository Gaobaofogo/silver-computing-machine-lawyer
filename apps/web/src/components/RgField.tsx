import React from 'react';
import { Control, Controller } from 'react-hook-form';
import { formatRg } from '../lib/masks';
import { validarRg } from '../lib/validators';

interface RgFieldProps {
  name: string;
  control: any;
  label?: string;
  error?: string;
  required?: boolean;
}

export const RgField: React.FC<RgFieldProps> = ({ name, control, label = 'RG', error, required = false }) => {
  return (
    <div className="space-y-2">
      <label htmlFor={name}>{label} {required && <span className="text-error ml-1">*</span>}</label>
      <Controller
        control={control}
        name={name}
        render={({ field }) => {
          const value = field.value ?? '';
          
          return (
            <input
              id={name}
              type="text"
              aria-label="RG do Cliente"
              placeholder="123.456.789"
              className="w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary"
              value={formatRg(value)}
              maxLength={12}
              onChange={(e) => {
                field.onChange(formatRg(e.target.value));
              }}
            />
          );
        }}
      />
      {error && <p role="alert" className="text-error text-sm">{error}</p>}
    </div>
  );
};