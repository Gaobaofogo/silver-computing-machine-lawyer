import React from 'react';
import { useFormContext } from 'react-hook-form';
import { buildRules, useFieldError, type BaseFieldProps } from './FieldShell';
import type { SelectOption } from './SelectField';

export type RadioGroupFieldProps = BaseFieldProps & {
  options: ReadonlyArray<SelectOption>;
  /** Prefixo dos ids gerados (grupo, rótulo, erro); padrão: `name`. */
  id?: string;
  className?: string;
};

/** Grupo de opções exclusivas (radio) ligado ao formulário do contexto. */
export function RadioGroupField({ name, label, options, required, rules, id, hint, className }: RadioGroupFieldProps) {
  const { register } = useFormContext();
  const { hasError, errorText } = useFieldError(name);
  const groupId = id ?? name;
  const labelId = `${groupId}-rotulo`;
  const hintId = `${groupId}-dica`;
  const errorId = `${groupId}-erro`;
  const describedBy = [hint ? hintId : null, errorText ? errorId : null].filter(Boolean).join(' ') || undefined;
  const registered = register(name, buildRules(label, required, rules));

  return (
    <div className={className ? `space-y-1 ${className}` : 'space-y-1'}>
      <p id={labelId} className="block text-sm font-medium text-text">
        {label}
        {required && (
          <span aria-hidden="true" className="ml-1 text-error">
            *
          </span>
        )}
      </p>
      <div
        id={groupId}
        role="radiogroup"
        aria-labelledby={labelId}
        aria-invalid={hasError}
        aria-required={required || undefined}
        aria-describedby={describedBy}
        className="space-y-2"
      >
        {options.map((option) => (
          <label key={option.value} className="flex items-start gap-2 text-sm text-text">
            <input type="radio" value={option.value} className="mt-0.5 accent-primary" {...registered} />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
      {hint && (
        <p id={hintId} className="text-xs text-muted">
          {hint}
        </p>
      )}
      {errorText && (
        <p id={errorId} role="alert" className="text-sm text-error">
          {errorText}
        </p>
      )}
    </div>
  );
}
