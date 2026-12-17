import React from 'react';
import { Button } from './Button';

export interface ClearFiltersButtonProps {
  onClick: () => void;
}

// type="button": it often sits inside a filter <form> and must never submit it,
// so Enter in a text field keeps applying what was typed.
// The muted tone needs `!`: Tailwind emits `text-text`/`border-text` (outline)
// after `text-muted`/`border-border`, so a plain override would lose.
export const ClearFiltersButton: React.FC<ClearFiltersButtonProps> = ({ onClick }) => (
  <Button
    type="button"
    variant="outline"
    onClick={onClick}
    className="!border-border !text-muted hover:!bg-muted/5"
  >
    Limpar filtros
  </Button>
);
