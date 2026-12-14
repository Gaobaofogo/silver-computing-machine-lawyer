import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { useDebounced } from './useDebounced';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

test('returns the latest value only after it stops changing for the delay', () => {
  const { result, rerender } = renderHook(({ value }) => useDebounced(value, 300), {
    initialProps: { value: 'a' },
  });
  expect(result.current).toBe('a');

  rerender({ value: 'ab' });
  act(() => vi.advanceTimersByTime(200));
  rerender({ value: 'abc' });
  act(() => vi.advanceTimersByTime(200));
  expect(result.current).toBe('a');

  act(() => vi.advanceTimersByTime(100));
  expect(result.current).toBe('abc');
});
