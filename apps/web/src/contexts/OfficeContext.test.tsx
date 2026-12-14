import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { OfficeProvider, useCurrentOffice } from './OfficeContext';
import { apiFetch } from '../lib/api';
import { queryClient } from '../lib/queryClient';

vi.mock('../lib/api', () => ({
  apiFetch: vi.fn(),
}));

const mockApiFetch = vi.mocked(apiFetch);

const vinculos = [
  { vinculo_id: 'v1', user_id: 'u', escritorio_id: 'office-1', role: 'advogado', created_at: '2024-01-01' },
  { vinculo_id: 'v2', user_id: 'u', escritorio_id: 'office-2', role: 'assistente', created_at: '2024-01-02' },
];

// Formato real de GET /escritorios/{id} (escritorio_to_dict): a chave é `escritorio_id`, não `id`.
const offices: Record<string, unknown> = {
  'office-1': { escritorio_id: 'office-1', nome_fantasia: 'Office A' },
  'office-2': { escritorio_id: 'office-2', nome_fantasia: 'Office B' },
};

const TestConsumer: React.FC = () => {
  const { currentOffice, currentVinculo, setCurrentOffice } = useCurrentOffice();
  return (
    <div>
      <div data-testid="office-name">{currentOffice?.nome_fantasia ?? 'none'}</div>
      <div data-testid="office-role">{currentVinculo?.role ?? 'none'}</div>
      <button onClick={() => void setCurrentOffice('office-2')}>Switch to office-2</button>
    </div>
  );
};

const renderProvider = () => render(
  <OfficeProvider>
    <TestConsumer />
  </OfficeProvider>
);

describe('OfficeContext — fluxo de troca de escritório', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    document.cookie = 'active_escritorio_id=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
    mockApiFetch.mockImplementation(async (path: string) => {
      if (path === '/vinculos/me') return { status: 'ok', vinculos } as never;
      if (path === '/escritorios/office-1') return { status: 'ok', escritorio: offices['office-1'] } as never;
      if (path === '/escritorios/office-2') return { status: 'ok', escritorio: offices['office-2'] } as never;
      if (path === '/escritorios/office-2/ativar') {
        document.cookie = 'active_escritorio_id=office-2';
        return { status: 'ok' } as never;
      }
      return { status: 'ok' } as never;
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  test('loads offices and vinculos on mount', async () => {
    renderProvider();
    await waitFor(() => {
      expect(screen.getByTestId('office-name').textContent).toBe('Office A');
      expect(screen.getByTestId('office-role').textContent).toBe('advogado');
    });
  });

  test('currentOffice is null when no cookie or vinculos exist (error case)', async () => {
    // Mock API to return empty vinculos and no cookie
    mockApiFetch.mockImplementation(async (path: string) => {
      if (path === '/vinculos/me') return { status: 'ok', vinculos: [] } as never;
      return { status: 'ok' } as never;
    });
    // Clear cookie
    document.cookie = 'active_escritorio_id=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
    
    renderProvider();
    await waitFor(() => {
      // Loading should complete but no office selected
      expect(screen.getByTestId('office-name').textContent).toBe('none');
    });
  });

  test('switch posts /ativar, updates currentOffice and role', async () => {
    renderProvider();

    await waitFor(() => {
      expect(screen.getByTestId('office-name').textContent).toBe('Office A');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Switch to office-2' }));

    // POST to /ativar was issued
    await waitFor(() => {
      expect(mockApiFetch).toHaveBeenCalledWith('/escritorios/office-2/ativar', { method: 'POST' });
    });

    // Cookie persisted and context reflects new office + role
    await waitFor(() => {
      expect(screen.getByTestId('office-name').textContent).toBe('Office B');
      expect(screen.getByTestId('office-role').textContent).toBe('assistente');
    });

    await waitFor(() => {
      expect(document.cookie).toContain('active_escritorio_id=office-2');
    });
  });

  test('switch invalidates processos and users queries', async () => {
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

    renderProvider();
    await waitFor(() => {
      expect(screen.getByTestId('office-name').textContent).toBe('Office A');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Switch to office-2' }));

    await waitFor(() => {
      expect(screen.getByTestId('office-name').textContent).toBe('Office B');
    });

    await waitFor(() => {
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['processos'] });
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['users'] });
    });

    invalidateSpy.mockRestore();
  });

  test('handles activation error (401) without switching', async () => {
    mockApiFetch.mockImplementation(async (path: string) => {
      if (path === '/vinculos/me') return { status: 'ok', vinculos } as never;
      if (path === '/escritorios/office-1') return { status: 'ok', escritorio: offices['office-1'] } as never;
      if (path === '/escritorios/office-2') return { status: 'ok', escritorio: offices['office-2'] } as never;
      if (path === '/escritorios/office-2/ativar') throw new Error('401');
      return { status: 'ok' } as never;
    });

    renderProvider();
    await waitFor(() => {
      expect(screen.getByTestId('office-name').textContent).toBe('Office A');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Switch to office-2' }));

    await waitFor(() => {
      expect(screen.getByTestId('office-name').textContent).toBe('Office A');
    });
  });
});