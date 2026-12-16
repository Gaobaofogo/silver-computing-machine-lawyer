import React from 'react';
import { get, useFormContext, useFormState, type RegisterOptions, type Validate } from 'react-hook-form';

/** Classe única dos controles de formulário (input, select, textarea). */
export const controlClass =
  'w-full rounded-md border border-border bg-card px-3 py-2 text-sm text-text placeholder:text-muted ' +
  'focus:outline-none focus:ring-2 focus:ring-primary aria-[invalid=true]:border-error';

/** Regras extras de um campo. `required` é a prop do campo; `validate` soma-se à da máscara. */
export type FieldRules = Omit<RegisterOptions, 'required' | 'validate' | 'valueAsNumber' | 'valueAsDate' | 'setValueAs'> & {
  validate?: Validate<string, Record<string, unknown>> | Record<string, Validate<string, Record<string, unknown>>>;
};

export interface BaseFieldProps {
  name: string;
  label: string;
  required?: boolean;
  rules?: FieldRules;
  /** Texto de apoio sob o controle (ex.: contador), incluído na descrição acessível. */
  hint?: React.ReactNode;
}

/** Atributos ARIA/identificação que o invólucro entrega ao controle. */
export interface ControlProps {
  id: string;
  'aria-invalid': boolean;
  'aria-required': boolean | undefined;
  'aria-describedby': string | undefined;
}

/** Regra `minLength` com mensagem padrão: "<Label> deve ter ao menos <n> caracteres." */
export const minLength = (label: string, value: number) => ({
  value,
  message: `${label} deve ter ao menos ${value} caracteres.`,
});

/** Monta as regras do react-hook-form: required + validate da máscara + regras extras. */
export function buildRules(
  label: string,
  required: boolean | undefined,
  rules: FieldRules | undefined,
  maskValidate?: (value: string) => true | string,
): RegisterOptions {
  const { validate: extra, ...rest } = rules ?? {};
  const validate: Record<string, Validate<string, Record<string, unknown>>> = {};
  const requiredMessage = `${label}: campo obrigatório.`;
  // O `required` do react-hook-form aceita "   "; campo obrigatório só com espaços conta como vazio.
  if (required) {
    validate.blank = (value) => (typeof value === 'string' && value !== '' && value.trim() === '' ? requiredMessage : true);
  }
  if (maskValidate) {
    validate.mask = (value) => (value ? maskValidate(String(value)) : true);
  }
  if (typeof extra === 'function') validate.extra = extra;
  else if (extra) Object.assign(validate, extra);
  return {
    ...rest,
    required: required ? requiredMessage : false,
    validate,
  } as RegisterOptions;
}

/** Estado de erro do campo `name` no formulário do contexto. */
export function useFieldError(name: string): { hasError: boolean; errorText: string | undefined } {
  const { control } = useFormContext();
  const { errors } = useFormState({ control, name });
  const error = get(errors, name) as { message?: unknown } | undefined;
  const message = error?.message;
  return {
    hasError: error !== undefined,
    errorText: typeof message === 'string' && message ? message : undefined,
  };
}

/** Invólucro compartilhado: label (com asterisco), controle com ARIA e erro com role=alert. */
export function FieldShell({
  name,
  label,
  required,
  id,
  hint,
  children,
}: {
  name: string;
  label: string;
  required?: boolean;
  id?: string;
  hint?: React.ReactNode;
  children: (control: ControlProps) => React.ReactNode;
}) {
  const { hasError, errorText } = useFieldError(name);
  const controlId = id ?? name;
  const errorId = `${controlId}-erro`;
  const hintId = `${controlId}-dica`;
  const describedBy = [hint ? hintId : null, errorText ? errorId : null].filter(Boolean).join(' ') || undefined;

  return (
    <div className="space-y-1">
      <label htmlFor={controlId} className="block text-sm font-medium text-text">
        {label}
        {required && (
          <span aria-hidden="true" className="ml-1 text-error">
            *
          </span>
        )}
      </label>
      {children({
        id: controlId,
        'aria-invalid': hasError,
        'aria-required': required || undefined,
        'aria-describedby': describedBy,
      })}
      {hint && (
        <div id={hintId} className="text-xs text-muted">
          {hint}
        </div>
      )}
      {errorText && (
        <p id={errorId} role="alert" className="text-sm text-error">
          {errorText}
        </p>
      )}
    </div>
  );
}
