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
              className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-zinc-800 text-white text-xs font-medium"
              onClick={chip.onRemove}
              aria-label={`Remover ${chip.label}`}
            >
              {chip.label} ×
            </button>
          ))}
          <button
            onClick={onClearFilters}
            className="rounded-md px-3 py-1.5 text-sm font-medium border border-slate-200 text-slate-600 hover:bg-slate-50"
          >
            Limpar filtros
          </button>
        </>
      ) : (
        <button
          onClick={onClearFilters}
          className="rounded-md px-3 py-1.5 text-sm font-medium border border-slate-200 text-slate-600 hover:bg-slate-50"
        >
          Limpar filtros
        </button>
      )}
    </div>
  </div>
);