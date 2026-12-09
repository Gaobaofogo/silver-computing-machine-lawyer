import React from 'react';
import { useFormContext } from 'react-hook-form';
import { buildRules, controlClass, FieldShell, type BaseFieldProps } from './FieldShell';

export interface SelectOption {
  value: string;
  label: string;
}

export type SelectFieldProps = BaseFieldProps & {
  options: ReadonlyArray<SelectOption>;
  /** Texto da opção vazia (value ""); omitido, não há opção vazia. */
  placeholder?: string;
} & Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'name' | 'value' | 'defaultValue' | 'onChange' | 'onBlur' | 'required' | 'multiple'>;

/** Select ligado ao formulário do contexto. */
export function SelectField({ name, label, options, placeholder, required, rules, id, hint, className, ...selectProps }: SelectFieldProps) {
  const { register } = useFormContext();
  return (
    <FieldShell name={name} label={label} required={required} id={id} hint={hint}>
      {(control) => (
        <select
          {...selectProps}
          {...control}
          {...register(name, buildRules(label, required, rules))}
          className={className ? `${controlClass} ${className}` : controlClass}
        >
          {placeholder !== undefined && <option value="">{placeholder}</option>}
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      )}
    </FieldShell>
  );
}
