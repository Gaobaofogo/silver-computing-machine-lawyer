import React from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { useCurrentOffice } from '../contexts/OfficeContext';

export const Sidebar: React.FC = () => {
  const { user, logout } = useAuth();
  if (!user) return null;
  const { currentOffice, currentVinculo, offices, loading: officeLoading } = useCurrentOffice();
  const isAdmin = user.role === 'admin';
  const linkClass = 'hover:underline underline-offset-2';

  // Use office from context; fallback to user.escritorio from /me
  const officeName = currentOffice?.nome_fantasia ?? user.escritorio ?? '-';
  const officeRole = currentVinculo?.role ?? user.role;

  return (
    <aside className="w-64 flex flex-col bg-card border border-border p-4">
      <nav className="flex items-center gap-3 text-sm font-medium">
        <span>Judis</span>
        <div className="flex items-center gap-3">
          <Link to="/processos" className={linkClass}>Processos</Link>
          <Link to="/clientes" className={linkClass}>Clientes</Link>
          <Link to="/reclamados" className={linkClass}>Reclamados</Link>
          {isAdmin && <Link to="/admin/auditoria" className={linkClass}>Auditoria</Link>}
          {isAdmin && <Link to="/admin/usuarios" className={linkClass}>Usuarios</Link>}
          {isAdmin && <Link to="/admin/vinculos" className={linkClass}>Vinculos</Link>}
        </div>
      </nav>

      <main className="flex-1 overflow-y-auto space-y-4 pt-6">
        {officeLoading ? (
          <div className="space-y-2">
            <p className="text-xs font-semibold text-muted uppercase tracking-wider">Carregando...</p>
          </div>
        ) : (
          <div>
            <h3 className="font-semibold">{officeName} - {officeRole}</h3>
            {offices.length > 0 && (
              <ul className="list-disc pl-5 space-y-1">
                {offices.map((o) => (
                  <li key={o.id}>{o.nome_fantasia || o.id}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </main>
    </aside>
  );
};