import React from 'react';

export interface SkeletonProps {
  className?: string;
}

export const Skeleton: React.FC<SkeletonProps> = ({ className = '' }) => (
  <div data-testid="skeleton" className={`flex items-baseline rounded-md bg-card h-6 w-full px-3 py-2 animate-pulse ${className}`} aria-busy="true" role="status">
    <span className="relative flex-1 rounded-md bg-muted h-6 w-24 animate-pulse" />
    <span className="text-xs text-muted ml-2">Carregando…</span>
  </div>
);
