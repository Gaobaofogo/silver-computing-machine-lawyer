/**
 * ActiveOfficeScreen — a tela da rota, presa ao Escritório ativo (ADR-0008).
 *
 * Só monta a tela quando o Escritório já é conhecido, para que as primeiras
 * requisições dela o levem, e a monta de novo a cada troca: filtros digitados,
 * diálogos e dados do Escritório anterior somem sem que cada tela cuide disso.
 * Telas fora de um Escritório (`/login`, `/welcome`) e visitantes sem sessão não esperam.
 */
import React from 'react';
import { useLocation } from 'react-router-dom';
import { isOfficelessPath, useCurrentOffice } from '../contexts/OfficeContext';
import { useAuth } from '../features/auth/useAuth';

export const ActiveOfficeScreen: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading: authLoading } = useAuth();
  const { currentVinculo, loading: officeLoading, switching } = useCurrentOffice();
  const { pathname } = useLocation();

  if (!isOfficelessPath(pathname) && (authLoading || (user && officeLoading))) {
    return <p className="p-6 text-muted">Carregando…</p>;
  }
  if (switching) return null;
  return <React.Fragment key={currentVinculo?.escritorio_id ?? ''}>{children}</React.Fragment>;
};
