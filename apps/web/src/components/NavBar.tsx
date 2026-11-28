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
  const linkClass = 'hover:underline underline-offset-2';

  // Use office from context; fallback to user.escritorio from /me
  const officeName = currentOffice?.nome_fantasia ?? user.escritorio ?? '—';
  const officeRole = currentVinculo?.role ?? user.role;

  return (
    <nav className="px-6 py-3 bg-slate-900 text-slate-100 flex items-center justify-between"
         aria-label="Barra superior">
      <div className="flex items-center gap-4">
        <span className="font-semibold">Judis</span>
        <div className="flex items-center gap-3 text-sm">
          <Link to="/processos" className={linkClass}>Processos</Link>
          <Link to="/processos/novo" className={linkClass}>Novo processo</Link>
          <Link to="/clientes" className={linkClass}>Clientes</Link>
          <Link to="/clientes/novo" className={linkClass}>Novo cliente</Link>
          <Link to="/reclamados" className={linkClass}>Reclamados</Link>
          <Link to="/reclamados/novo" className={linkClass}>Novo reclamado</Link>
          {isAdmin && <Link to="/admin/auditoria" className={linkClass}>Auditoria</Link>}
          {isAdmin && <Link to="/admin/usuarios" className={linkClass}>Usuários</Link>}
          {isAdmin && <Link to="/admin/vinculos" className={linkClass}>Vínculos</Link>}
        </div>
      </div>
      <div className="flex items-center gap-3 text-sm">
        <span>{user.nome}</span>
        {officeLoading ? (
          <span className="flex items-center gap-1 px-2 py-0.5 rounded bg-slate-700 text-xs uppercase tracking-wider animate-pulse">
            <span role="img" aria-label="escritório">🏢</span>
            Carregando…
          </span>
        ) : (
          <span className="flex items-center gap-1 px-2 py-0.5 rounded bg-slate-700 text-xs uppercase tracking-wider">
            <span role="img" aria-label="escritório">🏢</span>
            {officeName} — {officeRole}
          </span>
        )}
        {!officeLoading && (
          <OfficeSelector offices={offices} />
        )}
        <button onClick={() => void logout()} aria-label="Encerrar sessão"
                className="underline underline-offset-2">Sair</button>
      </div>
    </nav>
  );
};
