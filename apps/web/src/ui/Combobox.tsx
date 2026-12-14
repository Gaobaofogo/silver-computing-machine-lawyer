import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import * as Popover from '@radix-ui/react-popover';
import { controlClass } from '../fields';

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
  /**
   * Busca no servidor: recebe o texto digitado e as `options` já chegam
   * filtradas (o combobox não filtra no cliente).
   */
  onQueryChange?: (query: string) => void;
  /** Rótulo do valor escolhido quando ele não está entre as `options` (ex.: id vindo da URL). */
  selectedLabel?: string;
}

const normalize = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * Combobox acessível (input + listbox) com filtro de texto no cliente ou,
 * com `onQueryChange`, busca no servidor.
 * A lista é um Radix Popover ancorado no input (posicionamento e dismissal);
 * o foco fica sempre no input.
 */
export const Combobox: React.FC<ComboboxProps> = ({
  label, options, value, onChange, onBlur, loading = false, loadError = null, error, required = false, placeholder,
  onQueryChange, selectedLabel,
}) => {
  const id = useId();
  const listId = `${id}-listbox`;
  const errorId = `${id}-error`;
  const selected = options.find((o) => o.value === value)
    ?? (value && selectedLabel ? { value, label: selectedLabel } : undefined);
  const [query, setQuery] = useState(selected?.label ?? '');

  // O valor escolhido mudou por fora (rótulo carregado pelo id, voltar do navegador):
  // o input acompanha, a menos que o usuário esteja digitando outro texto.
  const selectedText = selected?.label ?? '';
  const shownLabel = useRef(selectedText);
  useEffect(() => {
    const previous = shownLabel.current;
    shownLabel.current = selectedText;
    setQuery((q) => (q === '' || q === previous ? selectedText : q));
  }, [selectedText]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const filtered = useMemo(() => {
    const q = normalize(query.trim());
    // Com um item escolhido, o texto é o rótulo dele: lista tudo para permitir trocar.
    if (onQueryChange || !q || selected?.label === query) return options;
    return options.filter((o) => normalize(o.label).includes(q));
  }, [options, query, selected, onQueryChange]);

  const choose = (opt: ComboboxOption) => {
    onChange(opt.value);
    setQuery(opt.label);
    setOpen(false);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      // Lista fechada: abre na primeira opção; aberta: avança uma.
      if (!open) setActive(0);
      else setActive((i) => Math.min(i + 1, filtered.length - 1));
      setOpen(true);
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
  const inputRef = useRef<HTMLInputElement>(null);
  // Clique ou foco no próprio input não fecha a lista.
  const keepOpenOnInput = (e: { target: EventTarget | null; preventDefault: () => void }) => {
    if (e.target === inputRef.current) e.preventDefault();
  };

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <div className="relative">
        <label htmlFor={id} className="block text-sm font-medium text-text">
          {label}
          {required && <span aria-hidden="true" className="ml-1 text-error">*</span>}
        </label>
        <Popover.Anchor asChild>
          <input
            ref={inputRef}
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
            className={`mt-1 ${controlClass}`}
            placeholder={placeholder}
            value={query}
            onFocus={() => setOpen(true)}
            onBlur={() => { setOpen(false); onBlur?.(); }}
            onKeyDown={onKeyDown}
            onChange={(e) => {
              setQuery(e.target.value);
              onQueryChange?.(e.target.value);
              setOpen(true);
              setActive(0);
              if (value) onChange('');
            }}
          />
        </Popover.Anchor>
        <Popover.Content
          asChild
          align="start"
          sideOffset={4}
          onOpenAutoFocus={(e) => e.preventDefault()}
          onCloseAutoFocus={(e) => e.preventDefault()}
          onInteractOutside={keepOpenOnInput}
        >
          <ul id={listId} role="listbox" aria-label={label}
              className="z-50 max-h-60 w-[var(--radix-popover-trigger-width)] overflow-auto rounded-md border border-border bg-card shadow">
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
        </Popover.Content>
        {error && <p id={errorId} role="alert" className="mt-1 text-sm text-error">{error}</p>}
      </div>
    </Popover.Root>
  );
};
