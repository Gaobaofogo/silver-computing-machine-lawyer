import React from 'react';
import { Control, Controller } from 'react-hook-form';
import { formatSerie } from '../lib/masks';
import { validarSerie } from '../lib/validators';

interface SerieFieldProps {
  name: string;
  control: any;
  label?: string;
  error?: string;
  required?: boolean;
}

export const SerieField: React.FC<SerieFieldProps> = ({ name, control, label = 'Série', error, required = false }) => {
  return (
    <div className="space-y-2">
      <label htmlFor={name}>{label} {required && <span className="text-error ml-1">*</span>}</label>
      <Controller
        control={control}
        name={name}
        render={({ field }) => {
          const value = field.value ?? '';
          const formatted = formatSerie(value);
          const isValid = validarSerie(value).valid;
          
          return (
            <input
              id={name}
              type="text"
              inputMode="numeric"
              aria-label="Série do Cliente"
              placeholder="ex: 12345678"
              className="w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary"
              value={formatted}
              onChange={(e) => {
                field.onChange(formatSerie(e.target.value));
              }}
            />
          );
        }}
      />
      {error && <p role="alert" className="text-error text-sm">{error}</p>}
    </div>
  );
};