/**
 * OfficeContext — contexto de escritório ativo (tenant) do frontend.
 *
 * Responsabilidade:
 *   - Carrega a lista de vínculos do usuário via GET /vinculos/me.
 *   - Resolve o escritório ativo: cookie `active_escritorio_id` (set pelo
 *     POST /escritorios/{id}/ativar) ou, na ausência, o primeiro vínculo
 *     (created_at mais antigo) do usuário.
 *   - Expose setCurrentOffice(id) que dispara /ativar e persiste o cookie.
 *
 * Testid: o contexto emite `data-testid="office-context"` enquanto carrega
 * os vínculos, para permitir testes de loading state.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { apiFetch, ApiError } from '../lib/api';
import { queryClient } from '../lib/queryClient';
import { useAuth } from '../features/auth/useAuth';

export interface Office {
  escritorio_id: string;
  razao_social: string;
  nome_fantasia: string;
  cnpj: string;
  endereco?: string;
  telefone?: string | null;
  email?: string | null;
  responsavel_id?: string;
  /** Caminho da API do logo (`GET /escritorios/{id}/logo`) ou null sem logo. */
  logo_url?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface Vinculo {
  vinculo_id: string;
  user_id: string;
  escritorio_id: string;
  role: 'advogado' | 'assistente';
  created_at?: string | null;
}

interface OfficeContextValue {
  offices: Office[];
  currentOffice: Office | null;
  currentVinculo: Vinculo | null;
  loading: boolean;
  error: string | null;
  setCurrentOffice: (id: string) => Promise<void>;
  refresh: () => Promise<void>;
}

const OfficeContext = createContext<OfficeContextValue>({
  offices: [],
  currentOffice: null,
  currentVinculo: null,
  loading: true,
  error: null,
  setCurrentOffice: async () => {},
  refresh: async () => {},
});

function readActiveCookie(): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(/(?:^|;\s*)active_escritorio_id=([^;]*)/);
  return match ? decodeURIComponent(match[1]) : null;
}

export const OfficeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [offices, setOffices] = useState<Office[]>([]);
  const [vinculos, setVinculos] = useState<Vinculo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Vínculos pertencem a um usuário: recarrega quando a identidade autenticada muda
  // (login sem refresh, logout, troca de usuário). Enquanto os dados carregados são
  // de outro usuário, `loading` fica true já no render — senão o NoVinculoRedirect
  // veria "autenticado sem vínculo" e mandaria para /welcome antes do refetch.
  const { user } = useAuth();
  const userKey = user?.user_id ?? null;
  const [loadedFor, setLoadedFor] = useState<string | null | undefined>(undefined);
  const requestSeq = useRef(0);

  const refresh = useCallback(async () => {
    const seq = ++requestSeq.current;
    const isStale = () => seq !== requestSeq.current;
    try {
      const body = await apiFetch<{ status: string; vinculos: Vinculo[] }>('/vinculos/me', { redirectOn401: false });
      if (isStale()) return;
      const vins = body?.vinculos ?? [];
      setVinculos(vins);
      const ids = vins.map((v) => v.escritorio_id);
      const loadedOffices: Office[] = [];
      for (const id of ids) {
        try {
          const esc = await apiFetch<{ status: string; escritorio: Office }>(`/escritorios/${encodeURIComponent(id)}`);
          if (esc?.escritorio) loadedOffices.push(esc.escritorio);
        } catch {
          // silencioso: vínculo sem escritório legado
        }
      }
      if (isStale()) return;
      setOffices(loadedOffices);
      setError(null);
    } catch (e) {
      if (isStale()) return;
      if (e instanceof ApiError && e.status === 401) {
        setVinculos([]);
        setOffices([]);
        return;
      }
      setError(e instanceof Error ? e.message : 'Erro ao carregar escritórios');
    } finally {
      if (!isStale()) setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void refresh().then(() => { if (active) setLoadedFor(userKey); });
    return () => { active = false; };
  }, [refresh, userKey]);

  const setCurrentOffice = useCallback(async (id: string) => {
    try {
      await apiFetch(`/escritorios/${encodeURIComponent(id)}/ativar`, { method: 'POST' });
      await refresh();
      // Invalidate queries so client filters re-scope to the new office.
      queryClient.invalidateQueries({ queryKey: ['processos'] });
      queryClient.invalidateQueries({ queryKey: ['users'] });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro ao ativar escritório');
    }
  }, [refresh, queryClient]);

  const { currentOffice, currentVinculo } = useMemo(() => {
    const cookieId = readActiveCookie();
    let target: Vinculo | null = null;
    if (cookieId) {
      target = vinculos.find((v) => v.escritorio_id === cookieId) ?? null;
    }
    if (!target && vinculos.length > 0) {
      target = [...vinculos].sort((a, b) =>
        (a.created_at ?? '').localeCompare(b.created_at ?? '')
      )[0];
    }
    const office = target ? offices.find((o) => o.escritorio_id === target!.escritorio_id) ?? null : null;
    return { currentOffice: office, currentVinculo: target };
  }, [offices, vinculos]);

  const effectiveLoading = loading || loadedFor !== userKey;

  const value = useMemo(() => ({
    offices, currentOffice, currentVinculo, loading: effectiveLoading, error, setCurrentOffice, refresh,
  }), [offices, currentOffice, currentVinculo, effectiveLoading, error, setCurrentOffice, refresh]);

  return (
    <OfficeContext.Provider value={value}>
      <div data-testid="office-context">{children}</div>
    </OfficeContext.Provider>
  );
};

export const useCurrentOffice = (): OfficeContextValue => useContext(OfficeContext);