/**
 * apiFetch — wrapper tipado para chamadas à API (spec §2.4 / ADR-0009).
 *
 * - fetch JSON com `credentials: 'include'` (cookie HttpOnly, ADR-0006).
 * - Erros tipados: `ApiError` carrega `status` + `body` parseado.
 * - Handler 401: limpa storage de auth e redireciona para `/login`.
 */
export class ApiError extends Error {
  readonly status: number;
  readonly body: unknown;
  constructor(status: number, body: unknown, message?: string) {
    super(message ?? `API error ${status}`);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
}

const clearAuthAndRedirect = (): void => {
  try {
    localStorage.removeItem('auth');
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    sessionStorage.clear();
  } catch {
    // storage indisponível (ex.: SSR/test) — segue para o redirect
  }
  if (typeof window !== 'undefined') {
    window.location.assign('/login');
  }
};

export interface ApiFetchOptions extends RequestInit {
  /** Default true. /me frio e logout usam false — 401 ali não deve navegar (evita reload loop). */
  redirectOn401?: boolean;
}

export async function apiFetch<T = unknown>(path: string, init: ApiFetchOptions = {}): Promise<T> {
  const { redirectOn401 = true, ...rest } = init;
  const resp = await fetch(path, { credentials: 'include', ...rest });
  let body: unknown = null;
  const text = await resp.text();
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }
  // Handler 401 global (LGPD): limpa storage local e redireciona para /login para
  // encerrar sessão e evitar exposição de dados pessoais em telas autenticadas.
  if (resp.status === 401) {
    if (redirectOn401) clearAuthAndRedirect();
    throw new ApiError(401, body);
  }
  if (!resp.ok) {
    throw new ApiError(resp.status, body);
  }
  return body as T;
}
