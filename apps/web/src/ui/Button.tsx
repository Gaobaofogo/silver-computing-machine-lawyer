import React from 'react';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /**
   * Colours come only from the variant: Tailwind emits `text-text`/`border-text` after
   * `text-error`/`text-muted`, so a colour in `className` loses to the variant's.
   * For a red or muted button use `danger` or `subtle`.
   */
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'subtle';
}

const BASE_CLASS =
  'rounded-md px-3 py-1.5 text-sm font-medium transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';

const VARIANT_CLASS: Record<NonNullable<ButtonProps['variant']>, string> = {
  primary: 'bg-primary text-on-primary hover:bg-primary/90',
  secondary: 'bg-secondary text-on-primary hover:bg-secondary/90',
  outline: 'border border-text text-text hover:bg-text/10',
  ghost: 'bg-transparent text-text border border-text hover:bg-primary/5',
  /** Destructive action outside a confirmation dialog (Excluir, Remover). */
  danger: 'bg-transparent text-error border border-error hover:bg-error/10',
  /** Low-emphasis secondary action (Limpar filtros). */
  subtle: 'bg-transparent text-muted border border-border hover:bg-muted/5',
};

/**
 * Classes do botão base para outro elemento com cara de botão (ex.: o `<label>`
 * de um input de arquivo). As do chamador vêm por último.
 */
export const buttonClassName = (
  variant: NonNullable<ButtonProps['variant']> = 'primary',
  className = '',
): string => `${BASE_CLASS} ${VARIANT_CLASS[variant]} ${className}`.trim();

/**
 * Botão base. As classes do chamador vêm depois das de base, para estendê-las;
 * `disabled` vem só da prop.
 */
export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className = '', variant = 'primary', ...rest }, ref) => (
    <button
      ref={ref}
      {...rest}
      className={buttonClassName(variant, className)}
    />
  ),
);

Button.displayName = 'Button';
