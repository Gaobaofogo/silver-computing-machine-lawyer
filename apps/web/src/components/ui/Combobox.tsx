import React, { useId, useMemo, useState } from 'react';

export interface ComboboxOption {
  value: string;
  label: string;
}

export interface ComboboxProps {
  label: string;
  options: ComboboxOption[];
  /** Valor selecionado ('' quando nada foi escolhido). */
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  loading?: boolean;
  /** Mensagem quando as opções não puderam ser carregadas. */
  loadError?: string | null;
  /** Mensagem de validação do campo. */
  error?: string;
  required?: boolean;
  placeholder?: string;
}

const normalize = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Combobox acessível (input + listbox) com filtro de texto no cliente. */
export const Combobox: React.FC<ComboboxProps> = ({
  label, options, value, onChange, onBlur, loading = false, loadError = null, error, required = false, placeholder,
}) => {
  const id = useId();
  const listId = `${id}-listbox`;
  const errorId = `${id}-error`;
  const selected = options.find((o) => o.value === value);
  const [query, setQuery] = useState(selected?.label ?? '');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const filtered = useMemo(() => {
    const q = normalize(query.trim());
    // Com um item escolhido, o texto é o rótulo dele: lista tudo para permitir trocar.
    if (!q || selected?.label === query) return options;
    return options.filter((o) => normalize(o.label).includes(q));
  }, [options, query, selected]);

  const choose = (opt: ComboboxOption) => {
    onChange(opt.value);
    setQuery(opt.label);
    setOpen(false);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(i + 1, filtered.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter' && open && filtered[active]) {
      e.preventDefault();
      choose(filtered[active]);
    } else if (e.key === 'Escape' && open) {
      // Fecha só a lista, sem fechar o modal em volta.
      e.stopPropagation();
      setOpen(false);
    }
  };

  const activeId = open && filtered[active] ? `${id}-opt-${active}` : undefined;
  const inputCls = 'w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary';

  return (
    <div className="relative">
      <label htmlFor={id} className="text-xs font-semibold text-secondary">
        {label}{required && <span className="text-error"> *</span>}
      </label>
      <input
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={activeId}
        aria-required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        autoComplete="off"
        className={inputCls}
        placeholder={placeholder}
        value={query}
        onFocus={() => setOpen(true)}
        onBlur={() => { setOpen(false); onBlur?.(); }}
        onKeyDown={onKeyDown}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
          setActive(0);
          if (value) onChange('');
        }}
      />
      {open && (
        <ul id={listId} role="listbox" aria-label={label}
            className="absolute z-10 mt-1 max-h-60 w-full overflow-auto rounded-md border border-border bg-card shadow">
          {loading && <li className="px-3 py-2 text-sm text-muted">Carregando…</li>}
          {!loading && loadError && <li className="px-3 py-2 text-sm text-error">{loadError}</li>}
          {!loading && !loadError && filtered.length === 0 && (
            <li className="px-3 py-2 text-sm text-muted">Nenhum resultado</li>
          )}
          {!loading && !loadError && filtered.map((o, i) => (
            <li
              key={o.value}
              id={`${id}-opt-${i}`}
              role="option"
              aria-selected={o.value === value}
              className={`px-3 py-2 text-sm cursor-pointer ${i === active ? 'bg-primary/10' : ''}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(o)}
            >
              {o.label}
            </li>
          ))}
        </ul>
      )}
      {error && <p id={errorId} role="alert" className="text-error text-xs mt-1">{error}</p>}
    </div>
  );
};
