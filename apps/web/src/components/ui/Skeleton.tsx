import React from 'react';

export const Skeleton: React.FC = () => (
  <div data-testid="skeleton" className="flex items-baseline rounded-md bg-surface h-6 w-full px-3 py-2 animate-pulse" aria-busy="true" role="status">
    <span className="relative flex-1 rounded-md bg-muted h-6 w-24 animate-pulse" />
    <span className="text-xs text-muted ml-2">Carregando…</span>
  </div>
);