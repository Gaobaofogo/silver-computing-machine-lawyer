import { useEffect, useState } from 'react';

/** Typing pause before a typed value is applied (list filters, picker searches). */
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
