import React from 'react';

export interface ClearFiltersButtonProps {
  onClick: () => void;
}

// type="button": it often sits inside a filter <form> and must never submit it,
// so Enter in a text field keeps applying what was typed.
export const ClearFiltersButton: React.FC<ClearFiltersButtonProps> = ({ onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className="rounded-md px-3 py-1.5 text-sm font-medium border border-border text-muted hover:bg-muted/5 transition-colors"
  >
    Limpar filtros
  </button>
);
