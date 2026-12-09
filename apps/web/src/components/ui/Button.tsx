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
  const baseClass = 'rounded-md px-3 py-1.5 text-sm font-medium transition-colors';
  const variantClass = {
    primary: 'bg-primary text-on-primary hover:bg-primary/90 disabled:opacity-50',
    secondary: 'bg-secondary text-on-primary hover:bg-secondary/90 disabled:opacity-50',
    outline: 'border border-text text-text hover:bg-text/10 disabled:opacity-50',
    ghost: 'bg-transparent text-text border border-text hover:bg-primary/5 disabled:opacity-50',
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