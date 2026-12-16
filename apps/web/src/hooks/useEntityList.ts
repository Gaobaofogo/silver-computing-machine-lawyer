import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import { TYPING_DEBOUNCE_MS } from './useDebounced';

/** Itens por página das listas (ADR-0012). */
export const PAGE_SIZE = 20;

export type EntityListFilters<K extends string> = Record<K, string>;

export interface UseEntityListOptions<TRow, TBody, K extends string = string> {
  /** Caminho da API, ex.: `/clientes`. */
  endpoint: string;
  /**
   * Filtros (inclui a busca) lidos/escritos na URL. Cada nome é ao mesmo tempo a
   * chave na query string da página e o parâmetro enviado à API.
   */
  filters: readonly K[];
  /** Extrai as linhas do envelope da API, ex.: `(b) => b.clientes`. */
  selectRows: (body: TBody) => TRow[];
  /**
   * `server` (padrão): a API filtra e pagina (`limit`/`offset`, lê `total`).
   * `client`: busca tudo uma vez e filtra/pagina em memória (listas de admin pequenas).
   */
  mode?: 'server' | 'client';
  /** Modo cliente: predicado de filtro em memória. Sem ele, nada é filtrado. */
  matches?: (row: TRow, filters: EntityListFilters<K>) => boolean;
  /** `false` não busca a lista (ex.: falta o contexto do endpoint). Padrão `true`. */
  enabled?: boolean;
}

export interface EntityList<TRow, K extends string = string> {
  rows: TRow[];
  /** Total de linhas após os filtros (todas as páginas). */
  total: number;
  /** Página atual, começando em 1. */
  page: number;
  pageCount: number;
  isLoading: boolean;
  error: unknown;
  filters: EntityListFilters<K>;
  /**
   * Altera filtros (valor vazio remove da URL) e volta para a página 1. Com
   * `{ replace: true }` troca a entrada atual do histórico em vez de empilhar
   * outra (filtro a cada tecla).
   */
  setFilters: (changes: Partial<EntityListFilters<K>>, options?: { replace?: boolean }) => void;
  /** Remove todos os filtros e volta para a página 1. Aceita `{ replace: true }` como `setFilters`. */
  clearFilters: (options?: { replace?: boolean }) => void;
  /**
   * Valores que os campos de filtro mostram: iguais a `filters` (URL), exceto
   * enquanto um valor digitado espera a pausa de `editFilters(..., { debounce: true })`.
   */
  filterInputs: EntityListFilters<K>;
  /**
   * Edita filtros a partir dos campos. Atualiza `filterInputs` na hora. Sem
   * `debounce`, aplica estas mudanças e as pendentes na URL de imediato (replace,
   * página 1). Com `debounce: true`, aplica quando nenhuma outra edição com
   * debounce chega por `TYPING_DEBOUNCE_MS`.
   */
  editFilters: (changes: Partial<EntityListFilters<K>>, options?: { debounce?: boolean }) => void;
  /** Aplica já as edições pendentes (Enter no formulário de filtros). */
  flushFilters: () => void;
  /**
   * Props para espalhar no `<form>` de filtros: envio e Enter num campo de texto
   * aplicam as edições pendentes na hora, sem envio nativo; sem validação nativa.
   */
  filterFormProps: FilterFormProps;
  setPage: (page: number) => void;
  /** Todas as linhas filtradas, independente da página (exportação). */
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
 * useEntityList — estado de uma tela de lista guardado na URL (filtros, busca e
 * `page`), com a busca via TanStack Query. Ver ADR-0012.
 */
export function useEntityList<TRow, TBody, K extends string = string>(
  options: UseEntityListOptions<TRow, TBody, K>,
): EntityList<TRow, K> {
  const { endpoint, filters: filterNames, selectRows, mode = 'server', matches, enabled = true } = options;
  const [searchParams, setSearchParams] = useSearchParams();

  const filterKey = filterNames.map((name) => `${name}=${searchParams.get(name) ?? ''}`).join('&');
  const filters = useMemo(
    () => Object.fromEntries(filterNames.map((name) => [name, searchParams.get(name) ?? ''])) as EntityListFilters<K>,
    // filterKey resume os valores lidos da URL: o objeto só muda quando eles mudam.
    [filterKey],
  );
  const parsedPage = Number(searchParams.get('page'));
  const page = Number.isInteger(parsedPage) && parsedPage >= 1 ? parsedPage : 1;

  const apiFilters = useMemo(() => {
    const params = new URLSearchParams();
    for (const name of filterNames) if (filters[name]) params.set(name, filters[name]);
    return params;
  }, [filterNames, filters]);

  /** Busca a página e recusa uma resposta sem a lista (ex.: HTML), que viraria `undefined` nas telas. */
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
    placeholderData: keepPreviousData,
    enabled: enabled && isServer,
  });
  const clientQuery = useQuery({
    queryKey: ['entity-list', endpoint, 'all'],
    queryFn: () => fetchList<TBody>(endpoint),
    enabled: enabled && !isServer,
  });

  const clientFiltered = useMemo(() => {
    if (isServer || !clientQuery.data) return [];
    const all = selectRows(clientQuery.data);
    return matches ? all.filter((row) => matches(row, filters)) : all;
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
    (options?: { replace?: boolean }) => {
      cancelPending();
      writeFilters(Object.fromEntries(filterNames.map((name) => [name, ''])) as Partial<EntityListFilters<K>>, options);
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
    (nextPage: number) =>
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        if (nextPage > 1) next.set('page', String(nextPage));
        else next.delete('page');
        return next;
      }),
    [setSearchParams],
  );

  const fetchAll = useCallback(async () => {
    if (!isServer) return clientFiltered;
    return selectRows(await apiFetch<TBody>(`${endpoint}${queryString(apiFilters)}`));
  }, [isServer, clientFiltered, selectRows, endpoint, apiFilters]);

  return {
    rows,
    total,
    page,
    pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    isLoading: active.isLoading,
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
