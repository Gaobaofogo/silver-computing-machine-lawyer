import React from 'react';
import { Control, Controller } from 'react-hook-form';
import { formatPisPasep, formatRg } from '../lib/masks';
import { validarPisPasep } from '../lib/validators';

interface PisPasepFieldProps {
  name: string;
  control: any;
  label?: string;
  error?: string;
  required?: boolean;
}

export const PisPasepField: React.FC<PisPasepFieldProps> = ({ name, control, label = 'PIS/PASEP', error, required = false }) => {
  return (
    <div className="space-y-2">
      <label htmlFor={name}>{label} {required && <span className="text-error ml-1">*</span>}</label>
      <Controller
        control={control}
        name={name}
        render={({ field }) => {
          const value = field.value ?? '';
          const formatted = formatPisPasep(value);
          const isValid = validarPisPasep(value).valid;
          
          return (
            <input
              id={name}
              type="text"
              aria-label="PIS/PASEP do Cliente"
              placeholder="000.00000.00-X"
              className="w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary"
              value={formatted}
              onChange={(e) => {
                field.onChange(formatPisPasep(e.target.value));
              }}
            />
          );
        }}
      />
      {error && <p role="alert" className="text-error text-sm">{error}</p>}
    </div>
  );
};