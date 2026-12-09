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
    <div className={`bg-card rounded-md border border-border shadow-sm ${className}`}>
      {children}
    </div>
  );
};