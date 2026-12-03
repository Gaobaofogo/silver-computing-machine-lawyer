import React from 'react';

export interface ButtonProps {
  className?: string;
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost';
  onClick?: (e: React.MouseEvent) => void;
  children?: React.ReactNode;
}

export const Button: React.FC<ButtonProps> = ({
  className = '',
  variant = 'primary',
  onClick,
  children = '',
}) => {
  const baseClass = 'rounded-md px-3 py-1.5 text-sm font-medium';
  const variantClass = {
    primary: 'bg-primary text-white hover:bg-primary/90',
    secondary: 'bg-secondary text-primary hover:bg-secondary/90',
    outline: 'border border-text text-text hover:bg-text/10',
    ghost: 'bg-transparent text-text border border-text',
  };

  return (
    <button
      className={`${className} ${baseClass} ${variantClass[variant]}`}
      onClick={onClick}
      disabled={className.includes('disabled')}
    >
      {children}
    </button>
  );
};