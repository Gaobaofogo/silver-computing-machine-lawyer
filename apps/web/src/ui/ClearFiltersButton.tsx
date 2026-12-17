import React from 'react';
import { Button } from './Button';

export interface ClearFiltersButtonProps {
  onClick: () => void;
}

// type="button": it often sits inside a filter <form> and must never submit it,
// so Enter in a text field keeps applying what was typed.
export const ClearFiltersButton: React.FC<ClearFiltersButtonProps> = ({ onClick }) => (
  <Button type="button" variant="subtle" onClick={onClick}>
    Limpar filtros
  </Button>
);
