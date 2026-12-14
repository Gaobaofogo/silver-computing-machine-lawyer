import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { vi, beforeEach, afterEach } from 'vitest';
import { NoVinculoRedirect } from './NoVinculoRedirect';
import { useAuth } from '../features/auth/useAuth';
import { useCurrentOffice } from '../contexts/OfficeContext';

vi.mock('../features/auth/useAuth', () => ({
  useAuth: vi.fn(),
  AuthProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock('../contexts/OfficeContext', () => ({
  useCurrentOffice: vi.fn(),
  OfficeProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

import React from 'react';

describe('NoVinculoRedirect', () => {
  beforeEach(() => {
    vi.mocked(useAuth).mockReset();
    vi.mocked(useCurrentOffice).mockReset();
  });
  afterEach(() => {
    vi.clearAllMocks();
  });

  const renderWithRoute = (children: React.ReactNode, initialEntry = '/welcome') =>
    render(
      <MemoryRouter initialEntries={[initialEntry]}>
        <NoVinculoRedirect>{children}</NoVinculoRedirect>
      </MemoryRouter>
    );

  const mockAuth = (user: unknown, loading: boolean, isAuthenticated: boolean) =>
    vi.mocked(useAuth).mockReturnValue({
      user,
      isAuthenticated,
      loading,
      login: async () => false,
      logout: async () => {},
    } as any);

  const vinculoE1 = { vinculo_id: 'v1', user_id: 'u1', escritorio_id: 'e1', role: 'advogado' };
  const mockOffice = (offices: unknown[], loading: boolean, currentVinculo: unknown = offices.length ? vinculoE1 : null) =>
    vi.mocked(useCurrentOffice).mockReturnValue({
      offices,
      currentOffice: null,
      currentVinculo,
      loading,
      error: null,
      setCurrentOffice: async () => {},
      refresh: async () => {},
    } as any);

  test('ACR-10: durante authLoading renderiza children (WelcomePage) em vez de bloquear', () => {
    mockAuth(null, true, false);
    mockOffice([], true);

    renderWithRoute(<div data-testid="welcome-child">Bem-vindo ao Judis</div>);

    expect(screen.getByTestId('welcome-child')).toBeInTheDocument();
    expect(screen.getByText('Bem-vindo ao Judis')).toBeInTheDocument();
  });

  test('ACR-10: durante officeLoading renderiza children em vez de bloquear', () => {
    mockAuth({ user_id: 'u1', nome: 'User', role: 'advogado' }, false, true);
    mockOffice([], true);

    renderWithRoute(<div data-testid="welcome-child">Bem-vindo ao Judis</div>);

    expect(screen.getByTestId('welcome-child')).toBeInTheDocument();
  });

  test('ACR-6: após loading concluir, usuário autenticado sem vínculo — NoVinculoRedirect retorna Navigate para /welcome', () => {
    mockAuth({ user_id: 'u1', nome: 'User', role: 'advogado' }, false, true);
    mockOffice([], false);

    render(
      <MemoryRouter initialEntries={['/processos']}>
        <NoVinculoRedirect>
          <Routes>
            <Route path="/processos" element={<div data-testid="child">child</div>} />
            <Route path="/welcome" element={<div data-testid="welcome-page">Bem-vindo</div>} />
          </Routes>
        </NoVinculoRedirect>
      </MemoryRouter>
    );
    expect(screen.queryByTestId('child')).not.toBeInTheDocument();
    expect(screen.getByTestId('welcome-page')).toBeInTheDocument();
  });

  test('ACR-6: usuário sem vínculo já em /welcome vê a página (não um Navigate em branco)', () => {
    mockAuth({ user_id: 'u1', nome: 'User', role: 'advogado' }, false, true);
    mockOffice([], false);

    renderWithRoute(<div data-testid="welcome-child">Bem-vindo ao Judis</div>, '/welcome');

    expect(screen.getByTestId('welcome-child')).toBeInTheDocument();
  });

  test('ACR-6: usuário com vínculo válido renderiza children', () => {
    mockAuth({ user_id: 'u1', nome: 'User', role: 'advogado' }, false, true);
    mockOffice([{ escritorio_id: 'e1', razao_social: 'Escritório X', nome_fantasia: 'Escritório X', cnpj: '00.000.000/0000/0000-00' }], false);

    renderWithRoute(<div data-testid="welcome-child">Conteúdo do welcome</div>);

    expect(screen.getByTestId('welcome-child')).toBeInTheDocument();
    expect(screen.queryByTestId('welcome-page')).not.toBeInTheDocument();
  });

  test('com vínculo cujo escritório não carregou (offices vazio) não redireciona para /welcome', () => {
    mockAuth({ user_id: 'u1', nome: 'User', role: 'advogado' }, false, true);
    mockOffice([], false, vinculoE1);

    renderWithRoute(<div data-testid="child">Processos</div>, '/processos');

    expect(screen.getByTestId('child')).toBeInTheDocument();
  });
});
