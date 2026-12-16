import { useEffect, useState } from 'react';

/** Pausa de digitação antes de aplicar um texto (filtros das listas, buscas dos seletores). */
export const TYPING_DEBOUNCE_MS = 300;

/** `value` after it has stopped changing for `ms` milliseconds. */
export function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return debounced;
}
