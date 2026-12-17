/**
 * apiFetch — wrapper tipado para chamadas à API (spec §2.4 / ADR-0009).
 *
 * - fetch JSON com `credentials: 'include'` (cookie HttpOnly, ADR-0006).
 * - Erros tipados: `ApiError` carrega `status` + `body` parseado.
 * - Handler 401: limpa storage de auth e redireciona para `/login`.
 * - `escritorio_id`: acrescentado a cada requisição (também em `apiDownload`) com o
 *   Escritório ativo; as telas não lidam com ele (ADR-0008).
 */
import { ESCRITORIO_PARAM } from './addressParams';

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

/** Requisições feitas antes de o Escritório ser conhecido: vão sem o parâmetro. */
const WITHOUT_ESCRITORIO = ['/auth/login', '/me', '/vinculos/me'];

let requestEscritorio: string | null = null;

/** Escritório enviado nas próximas requisições. Quem decide, e o único a chamar, é o `OfficeContext`. */
export const setRequestEscritorio = (escritorioId: string | null): void => {
  requestEscritorio = escritorioId;
};

const withEscritorio = (path: string): string => {
  // A API recusa um `escritorio_id` vazio: sem Escritório, o parâmetro não vai.
  if (!requestEscritorio || WITHOUT_ESCRITORIO.includes(path.split('?')[0])) return path;
  return `${path}${path.includes('?') ? '&' : '?'}${ESCRITORIO_PARAM}=${encodeURIComponent(requestEscritorio)}`;
};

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
  const resp = await fetch(withEscritorio(path), { credentials: 'include', ...rest });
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

/** Extrai o nome do arquivo de um header Content-Disposition (`filename*=` ou `filename=`). */
const filenameFromDisposition = (header: string | null): string | null => {
  if (!header) return null;
  const star = /filename\*=(?:UTF-8'')?([^;]+)/i.exec(header);
  if (star) {
    try {
      return decodeURIComponent(star[1].trim().replace(/^"|"$/g, ''));
    } catch {
      // valor malformado — tenta filename= abaixo
    }
  }
  const plain = /filename=([^;]+)/i.exec(header);
  return plain ? plain[1].trim().replace(/^"|"$/g, '') : null;
};

/**
 * apiDownload — baixa um arquivo binário da API (ex.: relatórios PDF) e dispara o
 * download no navegador, com o mesmo contrato de erros/401 de `apiFetch`.
 * O nome do arquivo vem do `Content-Disposition` do servidor; `fallbackName` só
 * é usado quando o header não traz um.
 */
export async function apiDownload(path: string, fallbackName: string): Promise<void> {
  const resp = await fetch(withEscritorio(path), { credentials: 'include' });
  if (!resp.ok) {
    let body: unknown = null;
    const text = await resp.text();
    if (text) {
      try {
        body = JSON.parse(text);
      } catch {
        body = text;
      }
    }
    if (resp.status === 401) clearAuthAndRedirect();
    throw new ApiError(resp.status, body);
  }
  const blob = await resp.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filenameFromDisposition(resp.headers.get('Content-Disposition')) ?? fallbackName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Mensagem legível de um erro da API: `detail` do backend quando for texto; quando for lista,
 * seus itens texto (ex.: regras da política de senha) ou as `msg` dos erros de validação
 * (`detail: [{msg, loc}]`), unidos por "; "; senão `fallback`.
 *
 * `labelOf(loc)`, se dado, nomeia o item do formulário de um erro de validação pelo seu
 * `loc` (ex.: `['body', 'secoes', 2]` → "Seção 3"); a mensagem sai como "<rótulo>: <msg>".
 * Sem rótulo (null), sai só a `msg`.
 */
export const apiErrorMessage = (
  err: unknown,
  fallback: string,
  labelOf?: (loc: readonly unknown[]) => string | null,
): string => {
  if (err instanceof ApiError) {
    const detail = (err.body as { detail?: unknown } | null)?.detail;
    if (typeof detail === 'string' && detail) return detail;
    if (Array.isArray(detail)) {
      const messages = detail
        .map((d) => (typeof d === 'string' ? d : validationMessage(d, labelOf)))
        .filter((m): m is string => typeof m === 'string' && m !== '');
      if (messages.length) return messages.join('; ');
    }
  }
  return fallback;
};

const validationMessage = (
  error: unknown,
  labelOf?: (loc: readonly unknown[]) => string | null,
): string | null => {
  const { msg, loc } = (error ?? {}) as { msg?: unknown; loc?: unknown };
  if (typeof msg !== 'string' || msg === '') return null;
  const label = labelOf && Array.isArray(loc) ? labelOf(loc) : null;
  return label ? `${label}: ${msg}` : msg;
};

/**
 * Mensagem de falha ao carregar uma tela de lista (docs/glossario-erros.md):
 * o `detail` do backend quando houver, senão "Erro ao carregar <itens>.".
 */
export const listLoadError = (err: unknown, items: string): string =>
  apiErrorMessage(err, `Erro ao carregar ${items}.`);
