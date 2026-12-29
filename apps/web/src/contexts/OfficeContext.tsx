/**
 * OfficeContext — contexto de escritório ativo (tenant) do frontend (ADR-0008).
 *
 * É o único lugar que decide o Escritório ativo, nesta ordem:
 *   1. `escritorio_id` do endereço, se o usuário tem Vínculo nele;
 *   2. o que já estava ativo nesta aba do navegador;
 *   3. o do Vínculo mais antigo.
 * Um endereço aberto com um Escritório em que o usuário não tem Vínculo é recusado:
 * aviso e, com replace, o Dashboard do Vínculo mais antigo.
 * Nada é guardado no navegador (cookie, localStorage, sessionStorage). Um endereço
 * sem o parâmetro o recebe com replace; `navigate('/processos/123')` continua no
 * mesmo Escritório. Trocar de Escritório é trocar o endereço (`setCurrentOffice`).
 *
 * As funções de `lib/api` enviam o Escritório decidido aqui em cada requisição, e
 * `layout/ActiveOfficeScreen` monta a tela da rota de novo a cada troca.
 */
import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPath, matchPath, parsePath, useLocation, useNavigate } from 'react-router-dom';
import { ESCRITORIO_PARAM } from '../lib/addressParams';
import { apiFetch, ApiError, setRequestEscritorio } from '../lib/api';
import { queryClient } from '../lib/queryClient';
import { useAuth } from '../features/auth/useAuth';
import { useToast } from '../ui/Toast';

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
  /**
   * O Escritório ativo acabou de mudar e os dados do anterior ainda não foram
   * descartados, ou o endereço foi recusado e vai ser trocado: nenhuma tela pode estar montada (ver `ActiveOfficeScreen`).
   */
  switching: boolean;
  /**
   * Falha (menos 401) ao carregar os Vínculos. Sem `currentVinculo`, não se sabe se o
   * usuário tem algum: é diferente de não ter. `refresh` tenta de novo.
   */
  error: string | null;
  /** Troca de Escritório: mesmo caminho (ou a lista, num detalhe), só com o novo `escritorio_id`. */
  setCurrentOffice: (id: string) => void;
  refresh: () => Promise<void>;
}

const OfficeContext = createContext<OfficeContextValue>({
  offices: [],
  currentOffice: null,
  currentVinculo: null,
  loading: true,
  switching: false,
  error: null,
  setCurrentOffice: () => {},
  refresh: async () => {},
});

const NO_OFFICES: Office[] = [];

/** Telas fora de um Escritório: nunca recebem o parâmetro, e um que venha nelas é ignorado. */
const OFFICELESS_PATHS = ['/login', '/welcome'];
export const isOfficelessPath = (pathname: string): boolean => OFFICELESS_PATHS.includes(pathname);

/** Detalhe de um registro → a lista dele. O registro não existe em outro Escritório. */
const DETAIL_TO_LIST = {
  '/processos/:id': '/processos',
  '/clientes/:id': '/clientes',
  '/reclamados/:id': '/reclamados',
  '/publicacoes/:id': '/publicacoes',
};
/** Onde uma troca de Escritório feita em `pathname` abre. */
const pathAfterSwitch = (pathname: string): string => {
  if (isOfficelessPath(pathname)) return '/dashboard';
  return Object.entries(DETAIL_TO_LIST).find(([detail]) => matchPath(detail, pathname))?.[1] ?? pathname;
};

/** A regra do topo do arquivo. `addressId` sem Vínculo leva ao mais antigo, não ao que estava ativo. */
const resolveActive = (vinculos: Vinculo[], addressId: string | null, activeId: string | null): Vinculo | null => {
  const byId = (id: string | null) => vinculos.find((v) => v.escritorio_id === id);
  // Mesma ordem da API (`resolve_escritorio_ativo`).
  const oldest = () => [...vinculos].sort((a, b) =>
    (a.created_at ?? '').localeCompare(b.created_at ?? '') || a.vinculo_id.localeCompare(b.vinculo_id)
  )[0];
  return byId(addressId ?? activeId) ?? oldest() ?? null;
};

export const OfficeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Vínculos pertencem a um usuário e são guardados com a identidade dele: os de outro
  // usuário (login sem refresh, logout, troca de usuário) nunca valem para o atual.
  const { user } = useAuth();
  const userKey = user?.user_id ?? null;
  const [loaded, setLoaded] = useState<{ userKey: string; vinculos: Vinculo[] } | null>(null);
  const vinculos = loaded && loaded.userKey === userKey ? loaded.vinculos : null;
  const [loadedOffices, setLoadedOffices] = useState<Office[]>([]);
  const offices = vinculos ? loadedOffices : NO_OFFICES;
  const [error, setError] = useState<string | null>(null);
  // `loading` fica true já no render em que o usuário muda — senão o NoVinculoRedirect
  // veria "autenticado sem vínculo" e mandaria para /welcome antes do fetch.
  const [readyFor, setReadyFor] = useState<string | null>(null);
  const loading = readyFor !== userKey;

  const location = useLocation();
  const navigate = useNavigate();
  const officeless = isOfficelessPath(location.pathname);
  const addressIds = new URLSearchParams(location.search).getAll(ESCRITORIO_PARAM);
  const addressId = officeless ? null : addressIds[0] || null;

  // Escritório ativo até o último commit; `null` depois do logout ou da troca de usuário.
  const [activeId, setActiveId] = useState<string | null>(null);
  const currentVinculo = useMemo(
    () => (vinculos ? resolveActive(vinculos, addressId, activeId) : null),
    [vinculos, addressId, activeId],
  );
  const nextId = currentVinculo?.escritorio_id ?? null;
  const changing = nextId !== activeId;
  // Se o Escritório do endereço é o que já estava ativo, o link não foi recusado: foi o
  // Vínculo que deixou de existir com a tela aberta.
  const refused = addressId !== null && nextId !== null && addressId !== nextId && addressId !== activeId;
  const switching = changing || refused;

  // Layout effects rodam antes dos effects das telas, que é onde elas buscam dados:
  // a primeira requisição depois de uma troca já leva o novo Escritório. Enquanto os
  // Vínculos carregam, vale o do endereço.
  const requestId = vinculos ? nextId : addressId;
  useLayoutEffect(() => {
    setRequestEscritorio(requestId);
    return () => setRequestEscritorio(null);
  }, [requestId]);
  useLayoutEffect(() => {
    if (!changing) return;
    // Neste commit as telas já foram desmontadas; as próximas começam sem dados do anterior.
    if (activeId) queryClient.clear();
    setActiveId(nextId);
  }, [changing, activeId, nextId]);

  const toast = useToast();
  const needsParam = nextId !== null && !officeless && (addressIds.length !== 1 || addressIds[0] !== nextId);
  useLayoutEffect(() => {
    if (!needsParam || !nextId) return;
    if (refused) {
      toast.error('Você não tem vínculo com o escritório deste link.');
      navigate({ pathname: '/dashboard', search: new URLSearchParams({ [ESCRITORIO_PARAM]: nextId }).toString() }, { replace: true });
      return;
    }
    const params = new URLSearchParams(location.search);
    params.set(ESCRITORIO_PARAM, nextId);
    navigate({ pathname: location.pathname, search: params.toString(), hash: location.hash }, { replace: true, state: location.state });
  }, [needsParam, refused, nextId, location, navigate, toast]);

  const latest = useRef({ userKey, addressId, activeId });
  useLayoutEffect(() => { latest.current = { userKey, addressId, activeId }; });
  const requestSeq = useRef(0);

  const refresh = useCallback(async () => {
    const seq = ++requestSeq.current;
    const isStale = () => seq !== requestSeq.current;
    const requestedBy = latest.current.userKey;
    if (requestedBy === null) return;
    try {
      const body = await apiFetch<{ status: string; vinculos: Vinculo[] }>('/vinculos/me', { redirectOn401: false });
      if (isStale()) return;
      const vins = body?.vinculos ?? [];
      setLoaded({ userKey: requestedBy, vinculos: vins });
      // Os pedidos abaixo saem antes do próximo render: já levam o Escritório decidido.
      setRequestEscritorio(
        resolveActive(vins, latest.current.addressId, latest.current.activeId)?.escritorio_id ?? null,
      );
      const fetched: Office[] = [];
      for (const { escritorio_id: id } of vins) {
        try {
          const esc = await apiFetch<{ status: string; escritorio: Office }>(`/escritorios/${encodeURIComponent(id)}`);
          if (esc?.escritorio) fetched.push(esc.escritorio);
        } catch {
          // silencioso: vínculo sem escritório legado
        }
      }
      if (isStale()) return;
      setLoadedOffices(fetched);
      setError(null);
    } catch (e) {
      if (isStale()) return;
      if (e instanceof ApiError && e.status === 401) {
        setLoaded(null);
        setLoadedOffices([]);
        setError(null);
        return;
      }
      setError(e instanceof Error ? e.message : 'Erro ao carregar escritórios');
    }
  }, []);

  useEffect(() => {
    let active = true;
    void refresh().then(() => { if (active) setReadyFor(userKey); });
    return () => { active = false; requestSeq.current++; };
  }, [refresh, userKey]);

  const setCurrentOffice = useCallback((id: string) => {
    if (!id || id === nextId) return;
    navigate({
      pathname: pathAfterSwitch(location.pathname),
      search: new URLSearchParams({ [ESCRITORIO_PARAM]: id }).toString(),
    });
  }, [nextId, location.pathname, navigate]);

  const currentOffice = useMemo(
    () => (nextId ? offices.find((o) => o.escritorio_id === nextId) ?? null : null),
    [offices, nextId],
  );

  const value = useMemo(() => ({
    offices, currentOffice, currentVinculo, loading, switching, error, setCurrentOffice, refresh,
  }), [offices, currentOffice, currentVinculo, loading, switching, error, setCurrentOffice, refresh]);

  return (
    <OfficeContext.Provider value={value}>
      <div data-testid="office-context">{children}</div>
    </OfficeContext.Provider>
  );
};

export const useCurrentOffice = (): OfficeContextValue => useContext(OfficeContext);

/**
 * Endereço para `<Link to>`, com o Escritório ativo. Uma aba nova do navegador começa
 * sem memória do Escritório: todo link para uma tela do app passa por aqui.
 * `navigate()` não precisa, porque o provider completa o endereço.
 */
export const useOfficeLink = (): ((to: string) => string) => {
  const id = useCurrentOffice().currentVinculo?.escritorio_id;
  return useCallback((to) => {
    const path = parsePath(to);
    if (!id || isOfficelessPath(path.pathname ?? '')) return to;
    const params = new URLSearchParams(path.search);
    params.set(ESCRITORIO_PARAM, id);
    return createPath({ ...path, search: params.toString() });
  }, [id]);
};
