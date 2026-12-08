import React from 'react';

export interface CardProps {
  children?: React.ReactNode;
  className?: string;
}

export const Card: React.FC<CardProps> = ({
  children = '',
  className = '',
}) => {
  return (
    <div className={`bg-[var(--color-systemFill)] rounded-[var(--radius-medium)] border border-[var(--color-quaternaryLabel)] shadow-[var(--shadow-elevation1)] ${className}`}>
      {children}
    </div>
  );
};