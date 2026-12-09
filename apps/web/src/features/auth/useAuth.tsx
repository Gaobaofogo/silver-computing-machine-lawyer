/**
 * useAuth — hook de autenticação do frontend (ADR-0006).
 *
 * Persiste sessão em cookie HttpOnly (no backend). Frontend só consome /me
 * para popular o contexto; token nunca viaja em localStorage. LGPD:
 *   - Não persiste CPF/email em localStorage.
 *   - Logout não toca storage; cookie é expirado pelo backend
 *     (Set-Cookie Max-Age=0 quando POST /auth/logout existir;
 *      no MVP usamos limpeza de contexto no cliente + cookie Max-Age=0).
 */
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch } from '../../lib/api';
import type { MeResponse } from '../../types/api';

export interface AuthUser { user_id: string; nome: string; role: string; escritorio?: string }

interface AuthContextValue {
  user: AuthUser | null;
  isAuthenticated: boolean;
  loading: boolean;
  logoutError: string | null;
  login: (login: string, password: string) => Promise<boolean>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  isAuthenticated: false,
  loading: true,
  logoutError: null,
  login: async () => false,
  logout: async () => {},
});

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const navigate = useNavigate();

  const refresh = useCallback(async () => {
    try {
      const body = await apiFetch<MeResponse & { user_id?: string }>('/me', { redirectOn401: false });
      setUser({ user_id: body.sub ?? body.user_id ?? '', nome: body.nome, role: body.role, escritorio: (body as any).escritorio });
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const login = useCallback(async (loginStr: string, password: string) => {
    try {
      await apiFetch('/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ login: loginStr, password }),
        redirectOn401: false,
      });
      // Cookie HttpOnly set pelo backend; refazemos /me para resolver sub/nome/role.
      await refresh();
      navigate('/processos', { replace: true });
      return true;
    } catch {
      return false;
    }
  }, [navigate, refresh]);

  const logout = useCallback(async () => {
    // POST /auth/logout é obrigatório (04b/ADR-0006): não toleramos 404/ausência.
    // Em qualquer falha (não-2xx ou erro de rede) registramos o erro no contexto,
    // mas a sessão local é sempre encerrada e o usuário redirecionado a /login
    // (decisão de UX mínima: não deixar usuário preso em rota protegida).
    try {
      await apiFetch('/auth/logout', { method: 'POST', redirectOn401: false });
      setLogoutError(null);
    } catch (e) {
      const status = (e as { status?: number })?.status;
      setLogoutError(status ? `logout falhou: HTTP ${status}` : `logout falhou: ${e instanceof Error ? e.message : 'erro de rede'}`);
    }
    setUser(null);
    navigate('/login', { replace: true });
  }, [navigate]);

  const isAuthenticated = !!user;
  return (
    <AuthContext.Provider value={{ user, isAuthenticated, loading, logoutError, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextValue => useContext(AuthContext);
