import React from 'react';
import { useFormContext } from 'react-hook-form';
import type { Mask } from './masks';
import { buildRules, controlClass, FieldShell, type BaseFieldProps } from './FieldShell';

export type FieldProps = BaseFieldProps & {
  /** Máscara de documento: formata ao digitar e valida o valor. */
  mask?: Mask;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'name' | 'value' | 'defaultValue' | 'onChange' | 'onBlur' | 'required'>;

/** Campo de texto (text, email, date, number ou com máscara) ligado ao formulário do contexto. */
export function Field({ name, label, mask, required, rules, id, hint, className, ...inputProps }: FieldProps) {
  const { register } = useFormContext();
  const { onChange, ...registered } = register(name, buildRules(label, required, rules, mask?.validate));

  return (
    <FieldShell name={name} label={label} required={required} id={id} hint={hint}>
      {(control) => (
        <input
          type="text"
          placeholder={mask?.placeholder}
          inputMode={mask?.inputMode}
          {...inputProps}
          {...control}
          {...registered}
          className={className ? `${controlClass} ${className}` : controlClass}
          onChange={(event) => {
            if (mask) event.target.value = mask.format(event.target.value);
            return onChange(event);
          }}
        />
      )}
    </FieldShell>
  );
}
