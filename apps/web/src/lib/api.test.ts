import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { apiFetch, apiErrorMessage, ApiError, listLoadError } from './api';

const mockResponse = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('apiFetch', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
    // jsdom location is not assignable; stub via Object.defineProperty
    Object.defineProperty(window, 'location', {
      value: { ...window.location, assign: vi.fn() },
      writable: true,
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('calls fetch with credentials: include and parses JSON', async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValue(mockResponse(200, { status: 'ok', nome: 'Ana' }));
    const body = await apiFetch<{ status: string; nome: string }>('/me');
    expect(fetch).toHaveBeenCalledWith('/me', expect.objectContaining({ credentials: 'include' }));
    expect(body).toEqual({ status: 'ok', nome: 'Ana' });
  });

  it('throws ApiError with status and body on non-ok response', async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValue(mockResponse(422, { detail: 'invalido' }));
    const err = await apiFetch('/x').catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 422, body: { detail: 'invalido' } });
  });

  it('on 401 clears auth storage and redirects to /login', async () => {
    localStorage.setItem('auth', 'x');
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValue(mockResponse(401, { detail: 'unauthorized' }));
    await expect(apiFetch('/me')).rejects.toBeInstanceOf(ApiError);
    expect(localStorage.getItem('auth')).toBeNull();
    expect(window.location.assign).toHaveBeenCalledWith('/login');
  });
});

describe('apiErrorMessage', () => {
  it('usa o detail string do backend', () => {
    expect(apiErrorMessage(new ApiError(422, { detail: 'reclamado não encontrado no escritório' }), 'x'))
      .toBe('reclamado não encontrado no escritório');
  });
  it('junta as mensagens de uma lista de erros de validação', () => {
    const err = new ApiError(422, { detail: [{ msg: 'campo A inválido' }, { loc: ['b'] }, { msg: 'campo B inválido' }] });
    expect(apiErrorMessage(err, 'x')).toBe('campo A inválido; campo B inválido');
  });
  it('prefixa a msg com o rótulo que `labelOf` dá ao `loc` do erro', () => {
    const err = new ApiError(422, {
      detail: [
        { msg: 'sem corpo', loc: ['body', 'itens', 2] },
        { msg: 'acima do limite', loc: ['body', 'total'] },
      ],
    });
    const labelOf = (loc: readonly unknown[]) => (typeof loc[2] === 'number' ? `Item ${loc[2] + 1}` : null);
    expect(apiErrorMessage(err, 'x', labelOf)).toBe('Item 3: sem corpo; acima do limite');
  });
  it('cai no fallback sem detail utilizável', () => {
    expect(apiErrorMessage(new ApiError(500, null), 'Erro genérico')).toBe('Erro genérico');
    expect(apiErrorMessage(new Error('boom'), 'Erro genérico')).toBe('Erro genérico');
  });
});

describe('listLoadError', () => {
  it('sem detail do backend usa "Erro ao carregar <itens>."', () => {
    expect(listLoadError(new ApiError(500, null), 'processos')).toBe('Erro ao carregar processos.');
  });
  it('mostra o detail do backend quando houver', () => {
    expect(listLoadError(new ApiError(400, { detail: 'area invalida' }), 'processos')).toBe('area invalida');
  });
});
