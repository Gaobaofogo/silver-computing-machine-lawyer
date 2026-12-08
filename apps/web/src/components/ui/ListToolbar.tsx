import React from 'react';
import { SearchInput } from './SearchInput';

interface ListToolbarProps {
  searchValue: string;
  onSearchChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  activeFilters: Array<{ label: string; onRemove: () => void }>;
  onClearFilters: () => void;
}

export const ListToolbar: React.FC<ListToolbarProps> = ({
  searchValue,
  onSearchChange,
  placeholder = 'Buscar',
  ariaLabel = 'Buscar',
  activeFilters,
  onClearFilters,
}) => (
  <div className="flex flex-col md:flex-row items-center gap-4 mb-4 md:mb-0">
    <SearchInput value={searchValue} onChange={onSearchChange} placeholder={placeholder} ariaLabel={ariaLabel} />
    <div className="flex flex-col md:flex-row items-start gap-2 md:gap-4">
      {activeFilters.length > 0 ? (
        <>
          {activeFilters.map((chip) => (
            <button
              key={chip.label}
              className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[var(--color-primary)]/10 border border-[var(--color-primary)]/20 text-[var(--color-primary)] text-xs font-medium hover:bg-[var(--color-primary)]/15 transition-colors"
              onClick={chip.onRemove}
              aria-label={`Remover ${chip.label}`}
            >
              {chip.label} ×
            </button>
          ))}
          <button
            onClick={onClearFilters}
            className="rounded-md px-3 py-1.5 text-sm font-medium border border-[var(--color-quaternaryLabel)] text-[var(--color-secondaryLabel)] hover:bg-[var(--color-secondaryLabel)]/5 transition-colors"
          >
            Limpar filtros
          </button>
        </>
      ) : (
        <button
          onClick={onClearFilters}
          className="rounded-md px-3 py-1.5 text-sm font-medium border border-[var(--color-quaternaryLabel)] text-[var(--color-secondaryLabel)] hover:bg-[var(--color-secondaryLabel)]/5 transition-colors"
        >
          Limpar filtros
        </button>
      )}
    </div>
  </div>
);