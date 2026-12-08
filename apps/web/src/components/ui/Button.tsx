import React from 'react';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost';
}

export const Button: React.FC<ButtonProps> = ({
  className = '',
  variant = 'primary',
  onClick,
  children = '',
  disabled,
  ...rest
}) => {
  const baseClass = 'rounded-[var(--radius-medium)] px-3 py-1.5 text-sm font-medium transition-colors';
  const variantClass = {
    primary: 'bg-[var(--color-primary)] text-white hover:bg-[var(--color-primary)]/90 disabled:opacity-50',
    secondary: 'bg-[var(--color-secondary)] text-[var(--color-primary)] hover:bg-[var(--color-secondary)]/90 disabled:opacity-50',
    outline: 'border border-[var(--color-label)] text-[var(--color-label)] hover:bg-[var(--color-label)]/10 disabled:opacity-50',
    ghost: 'bg-transparent text-[var(--color-label)] border border-[var(--color-label)] hover:bg-[var(--color-primary)]/5 disabled:opacity-50',
  };

  return (
    <button
      {...rest}
      className={`${className} ${baseClass} ${variantClass[variant]}`}
      onClick={onClick}
      disabled={disabled ?? className.includes('disabled')}
    >
      {children}
    </button>
  );
};