import React from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { useCurrentOffice } from '../contexts/OfficeContext';
import { OfficeSelector } from './OfficeSelector';

export const NavBar: React.FC = () => {
  const { user, logout } = useAuth();
  if (!user) return null;
  const { currentOffice, currentVinculo, offices, loading: officeLoading } = useCurrentOffice();
  const isAdmin = user.role === 'admin';

  // Use office from context; fallback to user.escritorio from /me
  const officeName = currentOffice?.nome_fantasia ?? user.escritorio ?? '—';
  const officeRole = currentVinculo?.role ?? user.role;

  return (
    <>
    <header className="sticky top-0 z-40 bg-white border-b border-border shadow-sm md:hidden"
            aria-label="Navegação mobile">
      <nav className="flex items-center justify-between px-4 py-3">
        <span className="font-semibold text-primary">Judis</span>
        <div className="flex items-center gap-2">
          {officeLoading ? (
            <span className="text-xs font-medium text-muted">Carregando…</span>
          ) : (
            <span className="flex items-center gap-1 px-2 py-1 rounded bg-primary/10 text-primary text-xs font-medium">
              <span aria-hidden="true">🏢</span>
              {officeName} — {officeRole}
            </span>
          )}
          {!officeLoading && (
            <OfficeSelector offices={offices} />
          )}
          <button onClick={() => void logout()} aria-label="Encerrar sessão"
                  className="text-sm underline underline-offset-2">Sair</button>
        </div>
      </nav>
    </header>

    <footer className="fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-border shadow-md md:hidden"
            aria-label="Navegação inferior mobile">
      <nav className="grid grid-cols-4 gap-1 p-2">
        <Link to="/processos" className="flex flex-col items-center gap-1 px-2 py-2 text-xs text-muted hover:text-primary"
              aria-label="Processos">
          <span aria-hidden="true">📁</span> Processos
        </Link>
        <Link to="/clientes" className="flex flex-col items-center gap-1 px-2 py-2 text-xs text-muted hover:text-primary"
              aria-label="Clientes">
          <span aria-hidden="true">👥</span> Clientes
        </Link>
        <Link to="/reclamados" className="flex flex-col items-center gap-1 px-2 py-2 text-xs text-muted hover:text-primary"
              aria-label="Reclamados">
          <span aria-hidden="true">📋</span> Reclamados
        </Link>
        {isAdmin && (
          <Link to="/admin/escritorios" className="flex flex-col items-center gap-1 px-2 py-2 text-xs text-muted hover:text-primary"
                aria-label="Admin">
            <span aria-hidden="true">⚙️</span> Admin
          </Link>
        )}
      </nav>
    </footer>
    </>
  );
};