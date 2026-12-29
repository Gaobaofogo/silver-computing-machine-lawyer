import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import { TYPING_DEBOUNCE_MS } from './useDebounced';

/** Rows per list page (ADR-0012). */
export const PAGE_SIZE = 20;

export type EntityListFilters<K extends string> = Record<K, string>;

export interface UseEntityListOptions<TRow, TBody, K extends string = string> {
  /** API path, e.g. `/clientes`. */
  endpoint: string;
  /**
   * Filters (search included) read from and written to the URL. Each name is both
   * the page's query string key and the parameter sent to the API.
   */
  filters: readonly K[];
  /** Extracts the rows from the API envelope, e.g. `(b) => b.clientes`. */
  selectRows: (body: TBody) => TRow[];
  /**
   * `server` (default): the API filters and paginates (`limit`/`offset`, reads `total`).
   * `client`: fetches everything once and filters/paginates in memory (small admin lists).
   */
  mode?: 'server' | 'client';
  /**
   * Client mode: in-memory filter predicate. Without it, nothing is filtered.
   * `undefined` means it can't tell yet (it depends on data still missing): the row
   * is left out and the total counts as unknown.
   */
  matches?: (row: TRow, filters: EntityListFilters<K>) => boolean | undefined;
  /** `false` skips fetching (e.g. the endpoint's context is missing). Default `true`. */
  enabled?: boolean;
}

export interface EntityList<TRow, K extends string = string> {
  rows: TRow[];
  /** Row count after filtering (all pages). */
  total: number;
  /** Current page, starting at 1. Past the last page, the URL is replaced with the last one. */
  page: number;
  pageCount: number;
  isLoading: boolean;
  /** The rows and total on screen still belong to the previous filters or page. */
  isStale: boolean;
  error: unknown;
  filters: EntityListFilters<K>;
  /**
   * Changes filters (an empty value removes it from the URL) and goes back to
   * page 1. Cancels pending edits. With `{ replace: true }` it replaces the
   * current history entry instead of pushing a new one.
   */
  setFilters: (changes: Partial<EntityListFilters<K>>, options?: { replace?: boolean }) => void;
  /**
   * Removes every filter and goes back to page 1. Cancels pending edits. Always
   * replaces the current history entry, so Back leaves the list instead of
   * bringing the filters back.
   */
  clearFilters: () => void;
  /**
   * Values the filter fields show: equal to `filters` (URL), except while a typed
   * value waits for the pause of `editFilters(..., { debounce: true })`.
   */
  filterInputs: EntityListFilters<K>;
  /**
   * Edits filters from the fields and updates `filterInputs` at once. Without
   * `debounce`, writes these changes plus any pending ones to the URL right away
   * (replace, page 1). With `debounce: true`, writes them once no other debounced
   * edit arrives for `TYPING_DEBOUNCE_MS`.
   */
  editFilters: (changes: Partial<EntityListFilters<K>>, options?: { debounce?: boolean }) => void;
  /** Writes pending edits to the URL now (Enter in the filter form). */
  flushFilters: () => void;
  /**
   * Props to spread on the filter `<form>`: submit and Enter in a text input flush
   * pending edits instead of a native submit; native validation is off.
   */
  filterFormProps: FilterFormProps;
  setPage: (page: number) => void;
  /** Every filtered row, regardless of page (export). */
  fetchAll: () => Promise<TRow[]>;
}

export interface FilterFormProps {
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
  onKeyDown: (e: KeyboardEvent<HTMLFormElement>) => void;
  noValidate: true;
}

type Envelope = { total?: number };

const queryString = (params: URLSearchParams) => {
  const qs = params.toString();
  return qs ? `?${qs}` : '';
};

/**
 * useEntityList — a list screen's state kept in the URL (filters, search and
 * `page`), fetched through TanStack Query. See ADR-0012.
 */
export function useEntityList<TRow, TBody, K extends string = string>(
  options: UseEntityListOptions<TRow, TBody, K>,
): EntityList<TRow, K> {
  const { endpoint, filters: filterNames, selectRows, mode = 'server', matches, enabled = true } = options;
  const [searchParams, setSearchParams] = useSearchParams();

  const filterKey = filterNames.map((name) => `${name}=${searchParams.get(name) ?? ''}`).join('&');
  const filters = useMemo(
    () => Object.fromEntries(filterNames.map((name) => [name, searchParams.get(name) ?? ''])) as EntityListFilters<K>,
    // filterKey sums up the values read from the URL: the object changes only when they do.
    [filterKey],
  );
  const parsedPage = Number(searchParams.get('page'));
  const page = Number.isInteger(parsedPage) && parsedPage >= 1 ? parsedPage : 1;

  const apiFilters = useMemo(() => {
    const params = new URLSearchParams();
    for (const name of filterNames) if (filters[name]) params.set(name, filters[name]);
    return params;
  }, [filterNames, filters]);

  /** Fetches a page and rejects a response without the list (e.g. HTML), which would reach the screens as `undefined`. */
  const fetchList = async <T extends TBody>(path: string): Promise<T> => {
    const body = await apiFetch<T>(path);
    let rows: unknown;
    try {
      rows = selectRows(body);
    } catch {
      rows = undefined;
    }
    if (!Array.isArray(rows)) throw new Error('Resposta inesperada do servidor.');
    return body;
  };

  const isServer = mode === 'server';
  const serverQuery = useQuery({
    queryKey: ['entity-list', endpoint, filters, page],
    queryFn: () => {
      const params = new URLSearchParams(apiFilters);
      params.set('limit', String(PAGE_SIZE));
      params.set('offset', String((page - 1) * PAGE_SIZE));
      return fetchList<TBody & Envelope>(`${endpoint}${queryString(params)}`);
    },
    // The previous page stays on screen, unless it was past the last one: those rows
    // are empty only because the page didn't exist.
    placeholderData: (previous) =>
      previous && (previous.total ?? 0) > 0 && selectRows(previous).length === 0 ? undefined : previous,
    enabled: enabled && isServer,
  });
  const clientQuery = useQuery({
    queryKey: ['entity-list', endpoint, 'all'],
    queryFn: () => fetchList<TBody>(endpoint),
    enabled: enabled && !isServer,
  });

  const { clientFiltered, clientDecided } = useMemo(() => {
    if (isServer || !clientQuery.data) return { clientFiltered: [], clientDecided: false };
    const all = selectRows(clientQuery.data);
    if (!matches) return { clientFiltered: all, clientDecided: true };
    const verdicts = all.map((row) => matches(row, filters));
    return { clientFiltered: all.filter((_, i) => verdicts[i]), clientDecided: !verdicts.includes(undefined) };
  }, [isServer, clientQuery.data, selectRows, matches, filters]);

  let rows: TRow[];
  let total: number;
  if (isServer) {
    rows = serverQuery.data ? selectRows(serverQuery.data) : [];
    total = serverQuery.data?.total ?? rows.length;
  } else {
    rows = clientFiltered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
    total = clientFiltered.length;
  }
  const active = isServer ? serverQuery : clientQuery;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const totalKnown = isServer
    ? serverQuery.data?.total !== undefined && !serverQuery.isPlaceholderData
    : clientDecided;
  const pastLastPage = totalKnown && page > pageCount;

  // Field edits not yet written to the URL (typed text waiting for the pause).
  const [pending, setPending] = useState<Partial<EntityListFilters<K>>>({});
  const pendingRef = useRef<Partial<EntityListFilters<K>>>({});
  const timerRef = useRef<ReturnType<typeof setTimeout>>();
  const cancelPending = useCallback(() => {
    clearTimeout(timerRef.current);
    timerRef.current = undefined;
    if (Object.keys(pendingRef.current).length === 0) return;
    pendingRef.current = {};
    setPending({});
  }, []);
  const filterInputs = useMemo(() => ({ ...filters, ...pending }) as EntityListFilters<K>, [filters, pending]);

  // Filter key of the hook's own last URL write. The effect below uses it to tell
  // our writes apart from external ones: a keystroke typed between our write and
  // the effect must survive, so only external changes cancel pending values.
  const writtenKeyRef = useRef<string>();

  // When the URL's filters change from outside (Back/Forward, a link), the fields
  // follow the URL again and nothing pending is applied later. Our own writes
  // already cancelled at call time (setFilters/clearFilters), so they are skipped.
  useEffect(() => {
    const ownWrite = writtenKeyRef.current === filterKey;
    writtenKeyRef.current = undefined;
    if (!ownWrite) cancelPending();
  }, [filterKey, cancelPending]);
  // On unmount, drop the timer so nothing is written afterwards.
  useEffect(() => cancelPending, [cancelPending]);

  // Writes filter changes to the URL (empty value removes the param), back to page 1,
  // and records the resulting filter key as our own write.
  const writeFilters = useCallback(
    (changes: Partial<EntityListFilters<K>>, options?: { replace?: boolean }) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        for (const [name, value] of Object.entries(changes) as [string, string | undefined][]) {
          if (value) next.set(name, value);
          else next.delete(name);
        }
        next.delete('page');
        writtenKeyRef.current = filterNames.map((name) => `${name}=${next.get(name) ?? ''}`).join('&');
        return next;
      }, { replace: options?.replace });
    },
    [filterNames, setSearchParams],
  );

  const setFilters = useCallback(
    (changes: Partial<EntityListFilters<K>>, options?: { replace?: boolean }) => {
      cancelPending();
      writeFilters(changes, options);
    },
    [cancelPending, writeFilters],
  );

  const clearFilters = useCallback(
    () => {
      cancelPending();
      writeFilters(Object.fromEntries(filterNames.map((name) => [name, ''])) as Partial<EntityListFilters<K>>, { replace: true });
    },
    [cancelPending, filterNames, writeFilters],
  );

  // Applies pending values plus `changes` in a single URL write. Kept in a ref
  // because the timer needs the latest setFilters: one from an older render would
  // see that render's URL. Updated in a layout effect, not during render.
  const applyRef = useRef<(changes: Partial<EntityListFilters<K>>) => void>(() => {});
  useLayoutEffect(() => {
    applyRef.current = (changes) => setFilters({ ...pendingRef.current, ...changes }, { replace: true });
  });

  const editFilters = useCallback(
    (changes: Partial<EntityListFilters<K>>, options?: { debounce?: boolean }) => {
      if (!options?.debounce) {
        applyRef.current(changes);
        return;
      }
      pendingRef.current = { ...pendingRef.current, ...changes };
      setPending(pendingRef.current);
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => applyRef.current({}), TYPING_DEBOUNCE_MS);
    },
    [],
  );

  const flushFilters = useCallback(() => {
    if (Object.keys(pendingRef.current).length > 0) applyRef.current({});
  }, []);

  // Without a submit button and with several text inputs, the browser doesn't
  // submit the form on Enter, so Enter is handled on keydown as well.
  const filterFormProps = useMemo<FilterFormProps>(
    () => ({
      onSubmit: (e) => {
        e.preventDefault();
        flushFilters();
      },
      onKeyDown: (e) => {
        if (e.key !== 'Enter' || !(e.target instanceof HTMLInputElement)) return;
        e.preventDefault();
        flushFilters();
      },
      noValidate: true,
    }),
    [flushFilters],
  );

  const setPage = useCallback(
    (nextPage: number, options?: { replace?: boolean }) =>
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        if (nextPage > 1) next.set('page', String(nextPage));
        else next.delete('page');
        return next;
      }, { replace: options?.replace }),
    [setSearchParams],
  );

  // The list can shrink while its last page is open, and a link can name a page that
  // is gone. A total being refetched may be old, so it waits for the new one.
  const totalSettled = !active.isFetching && !active.isError;
  useLayoutEffect(() => {
    if (pastLastPage && totalSettled) setPage(pageCount, { replace: true });
  }, [pastLastPage, totalSettled, pageCount, setPage]);

  const fetchAll = useCallback(async () => {
    if (!isServer) return clientFiltered;
    return selectRows(await apiFetch<TBody>(`${endpoint}${queryString(apiFilters)}`));
  }, [isServer, clientFiltered, selectRows, endpoint, apiFilters]);

  return {
    rows,
    total,
    page,
    pageCount,
    isLoading: active.isLoading || pastLastPage,
    isStale: isServer && serverQuery.isPlaceholderData,
    error: active.error,
    filters,
    setFilters,
    clearFilters,
    filterInputs,
    editFilters,
    flushFilters,
    filterFormProps,
    setPage,
    fetchAll,
  };
}
