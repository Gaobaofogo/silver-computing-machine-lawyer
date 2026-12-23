import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { ApiError, apiDownload } from '../lib/api';
import { useReportDownload } from './useReportDownload';

vi.mock('../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/api')>();
  return { ...actual, apiDownload: vi.fn() };
});
const download = vi.mocked(apiDownload);

beforeEach(() => {
  download.mockReset();
});

describe('useReportDownload', () => {
  test('marca a linha como gerando enquanto baixa e libera ao terminar', async () => {
    let resolve!: () => void;
    download.mockReturnValueOnce(new Promise<void>((r) => { resolve = r; }));
    const { result } = renderHook(() => useReportDownload());

    let pending!: Promise<void>;
    act(() => {
      pending = result.current.download('p1', '/reports/processo/p1', 'processo_p1.pdf', 'Erro');
    });
    expect(result.current.downloading).toBe('p1');
    expect(download).toHaveBeenCalledWith('/reports/processo/p1', 'processo_p1.pdf');

    await act(async () => { resolve(); await pending; });
    expect(result.current.downloading).toBeNull();
    expect(result.current.error).toBeNull();
  });

  test('falha mostra a mensagem da API; novo download limpa o erro', async () => {
    download.mockRejectedValueOnce(new ApiError(404, { detail: 'Processo não encontrado' }));
    const { result } = renderHook(() => useReportDownload());

    await act(() => result.current.download('p1', '/x', 'x.pdf', 'Erro ao gerar'));
    expect(result.current.error).toBe('Processo não encontrado');
    expect(result.current.downloading).toBeNull();

    download.mockResolvedValueOnce(undefined);
    await act(() => result.current.download('p1', '/x', 'x.pdf', 'Erro ao gerar'));
    expect(result.current.error).toBeNull();
  });

  test('sem mensagem da API usa o texto de fallback', async () => {
    download.mockRejectedValueOnce(new ApiError(500, null));
    const { result } = renderHook(() => useReportDownload());

    await act(() => result.current.download('p1', '/x', 'x.pdf', 'Erro ao gerar'));
    expect(result.current.error).toBe('Erro ao gerar');
  });

  test('a chave pode ser um objeto (cliente + tipo de relatório)', async () => {
    let resolve!: () => void;
    download.mockReturnValueOnce(new Promise<void>((r) => { resolve = r; }));
    const { result } = renderHook(() => useReportDownload<{ clienteId: string; report: string }>());

    let pending!: Promise<void>;
    act(() => {
      pending = result.current.download({ clienteId: 'c1', report: 'procuracao' }, '/x', 'x.pdf', 'Erro');
    });
    expect(result.current.downloading).toEqual({ clienteId: 'c1', report: 'procuracao' });
    await act(async () => { resolve(); await pending; });
  });

  test('onError recebe a mensagem de cada falha', async () => {
    const onError = vi.fn();
    download.mockRejectedValueOnce(new ApiError(404, { detail: 'Nenhum processo' }));
    const { result } = renderHook(() => useReportDownload({ onError }));

    await act(() => result.current.download('r1', '/x', 'x.pdf', 'Erro ao gerar'));
    expect(onError).toHaveBeenCalledWith('Nenhum processo');

    download.mockResolvedValueOnce(undefined);
    await act(() => result.current.download('r1', '/x', 'x.pdf', 'Erro ao gerar'));
    expect(onError).toHaveBeenCalledTimes(1);
  });
});
