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
    <div className={`bg-card rounded-lg shadow-sm border border-border ${className}`}>
      {children}
    </div>
  );
};