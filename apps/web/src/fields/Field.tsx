import React from 'react';
import { useFormContext } from 'react-hook-form';
import type { Mask } from './masks';
import { maskInput } from './maskInput';
import { buildRules, controlClass, FieldShell, type BaseFieldProps } from './FieldShell';

export type FieldProps = BaseFieldProps & {
  /** Máscara de documento: formata ao digitar e valida o valor. */
  mask?: Mask;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'name' | 'value' | 'defaultValue' | 'onChange' | 'onBlur' | 'required'>;

/** Campo de texto (text, email, date, time, number ou com máscara) ligado ao formulário do contexto. */
export function Field({ name, label, mask, required, rules, id, hint, className, ...inputProps }: FieldProps) {
  const { register, getValues } = useFormContext();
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
            if (mask) {
              // Atribuir `value` leva o cursor para o fim: devolve-o ao lugar da edição.
              const input = event.target;
              const { value, caret } = maskInput(
                mask.format, input.value, input.selectionStart ?? input.value.length,
                String(getValues(name) ?? ''), (event.nativeEvent as InputEvent).inputType,
                mask.inputMode === 'numeric' || mask.inputMode === 'tel' ? /\d/ : undefined,
              );
              input.value = value;
              if (document.activeElement === input) input.setSelectionRange(caret, caret);
            }
            return onChange(event);
          }}
        />
      )}
    </FieldShell>
  );
}
