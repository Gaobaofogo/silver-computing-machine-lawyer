import React from 'react';
import { useController, useFormContext } from 'react-hook-form';

export type CheckboxFieldProps = {
  name: string;
  label: string;
  id?: string;
  /** Valor do campo quando marcado; desmarcado, o campo vale "". Padrão: "true". */
  checkedValue?: string;
  className?: string;
};

/**
 * Caixa de seleção ligada ao formulário do contexto. O valor é texto (`checkedValue`
 * ou ""), como o dos demais campos, para caber num filtro guardado na URL.
 */
export function CheckboxField({ name, label, id, checkedValue = 'true', className }: CheckboxFieldProps) {
  const { control } = useFormContext();
  const { field } = useController({ name, control });
  return (
    <label htmlFor={id ?? name} className={className ? `flex items-center gap-2 text-sm text-text ${className}` : 'flex items-center gap-2 text-sm text-text'}>
      <input
        type="checkbox"
        id={id ?? name}
        name={field.name}
        ref={field.ref}
        checked={field.value === checkedValue}
        onChange={(event) => field.onChange(event.target.checked ? checkedValue : '')}
        onBlur={field.onBlur}
        className="accent-primary"
      />
      <span>{label}</span>
    </label>
  );
}
