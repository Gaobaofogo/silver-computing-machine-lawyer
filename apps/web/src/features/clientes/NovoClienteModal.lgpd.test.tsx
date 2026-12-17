import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NovoClienteModal } from './NovoClienteModal';
import { ToastProvider } from '../../ui/Toast';

const storedValues = (storage: Storage): string[] =>
  Array.from({ length: storage.length }, (_, i) => storage.getItem(storage.key(i) ?? '') ?? '');

const renderModal = () => render(
  <QueryClientProvider client={new QueryClient()}>
    <ToastProvider><NovoClienteModal onSuccess={() => {}} onCancel={() => {}} /></ToastProvider>
  </QueryClientProvider>,
);

describe('NovoClienteModal LGPD', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  test('mascara o CPF digitado e não o grava em localStorage/sessionStorage', () => {
    renderModal();
    const cpfInput = screen.getByLabelText(/CPF/i) as HTMLInputElement;

    fireEvent.change(cpfInput, { target: { value: '41113345632' } });

    expect(cpfInput.value).toBe('411.133.456-32');
    const stored = [...storedValues(localStorage), ...storedValues(sessionStorage)].join('|');
    expect(stored).not.toContain('41113345632');
    expect(stored).not.toContain('411.133.456-32');
  });
});
