import React from 'react';
import { useFormContext } from 'react-hook-form';
import { buildRules, controlClass, FieldShell, type BaseFieldProps } from './FieldShell';

export type TextareaFieldProps = BaseFieldProps &
  Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'name' | 'value' | 'defaultValue' | 'onChange' | 'onBlur' | 'required'>;

/** Área de texto ligada ao formulário do contexto. */
export function TextareaField({ name, label, required, rules, id, hint, className, ...textareaProps }: TextareaFieldProps) {
  const { register } = useFormContext();
  return (
    <FieldShell name={name} label={label} required={required} id={id} hint={hint}>
      {(control) => (
        <textarea
          {...textareaProps}
          {...control}
          {...register(name, buildRules(label, required, rules))}
          className={className ? `${controlClass} ${className}` : controlClass}
        />
      )}
    </FieldShell>
  );
}
