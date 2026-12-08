import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { apiFetch, ApiError } from './api';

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
    expect(err.status).toBe(422);
    expect(err.body).toEqual({ detail: 'invalido' });
  });

  it('on 401 clears auth storage and redirects to /login', async () => {
    localStorage.setItem('auth', 'x');
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValue(mockResponse(401, { detail: 'unauthorized' }));
    await expect(apiFetch('/me')).rejects.toBeInstanceOf(ApiError);
    expect(localStorage.getItem('auth')).toBeNull();
    expect(window.location.assign).toHaveBeenCalledWith('/login');
  });
});
