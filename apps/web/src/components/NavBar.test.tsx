import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi, beforeEach, afterEach } from 'vitest';
import { NavBar } from './NavBar';
import { useAuth } from '../hooks/useAuth';
import { useCurrentOffice } from '../contexts/OfficeContext';

vi.mock('../hooks/useAuth', () => ({
  useAuth: vi.fn(),
  AuthProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock('../contexts/OfficeContext', () => ({
  useCurrentOffice: vi.fn(),
  OfficeProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

import React from 'react';

describe('NavBar', () => {
  const mockLoggedIn = (role: string, office?: string) => vi.mocked(useAuth).mockReturnValue({
    user: { user_id: 'x', nome: 'User', role, escritorio: office ?? 'Escritório X' },
    isAuthenticated: true,
    loading: false,
    login: async () => true,
    logout: async () => {},
  } as any);

  const mockOfficeContext = (office: { nome_fantasia: string; role: string } | null) => {
    vi.mocked(useCurrentOffice).mockReturnValue({
      currentOffice: office,
      currentVinculo: office ? { vinculo_id: 'v1', user_id: 'x', escritorio_id: 'e1', role: office.role, created_at: null } : null,
      offices: [],
      loading: false,
      error: null,
      setCurrentOffice: async () => {},
      refresh: async () => {},
    } as any);
  };

  beforeEach(() => {
    vi.mocked(useAuth).mockReset();
    vi.mocked(useCurrentOffice).mockReset();
  });
  afterEach(() => vi.clearAllMocks());

  const renderBar = () => render(<MemoryRouter><NavBar /></MemoryRouter>);

  test('sem user renderiza null', () => {
    vi.mocked(useAuth).mockReturnValue({
      user: null, isAuthenticated: false, loading: false,
      login: async () => false, logout: async () => {},
    } as any);
    const { container } = renderBar();
    expect(container.firstChild).toBeNull();
  });

  test.each(['advogado', 'assistente'])('%s ve links de cadastro e listagem mas nao admin', (role) => {
    mockLoggedIn(role);
    mockOfficeContext({ nome_fantasia: 'Escritório X', role });
    renderBar();
    expect(screen.getByRole('link', { name: 'Processos' })).toHaveAttribute('href', '/processos');
    expect(screen.getByRole('link', { name: 'Novo processo' })).toHaveAttribute('href', '/processos/novo');
    expect(screen.getByRole('link', { name: 'Clientes' })).toHaveAttribute('href', '/clientes');
    expect(screen.getByRole('link', { name: 'Novo cliente' })).toHaveAttribute('href', '/clientes/novo');
    expect(screen.getByRole('link', { name: 'Reclamados' })).toHaveAttribute('href', '/reclamados');
    expect(screen.getByRole('link', { name: 'Novo reclamado' })).toHaveAttribute('href', '/reclamados/novo');
    expect(screen.queryByRole('link', { name: 'Auditoria' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Usuários' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Encerrar sessão' })).toBeInTheDocument();
  });

  test('admin ve links de admin', () => {
    mockLoggedIn('admin');
    mockOfficeContext({ nome_fantasia: 'Escritório X', role: 'admin' });
    renderBar();
    expect(screen.getByRole('link', { name: 'Auditoria' })).toHaveAttribute('href', '/admin/auditoria');
    expect(screen.getByRole('link', { name: 'Usuários' })).toHaveAttribute('href', '/admin/usuarios');
    expect(screen.getByRole('link', { name: 'Novo processo' })).toBeInTheDocument();
  });

  test('exibe indicador de escritório e role do contexto', () => {
    mockLoggedIn('advogado');
    mockOfficeContext({ nome_fantasia: 'Escritório X', role: 'advogado' });
    renderBar();
    expect(screen.getByText('Escritório X — advogado')).toBeInTheDocument();
  });

  test('usa escritorio do /me quando contexto não tem office', () => {
    mockLoggedIn('advogado', 'Escritório Y');
    mockOfficeContext(null);
    renderBar();
    expect(screen.getByText('Escritório Y — advogado')).toBeInTheDocument();
  });
});
