/**
 * WelcomePage — Página de boas-vindas para usuários sem vínculo.
 *
 * Exibe mensagem explicando que o usuário precisa estar vinculado a um escritório
 * antes de acessar dados. Link administrativo exclusivo para admin global.
 * Interface atualizada com design tokens (ADR-0011).
 */
import React from 'react';
import { Link } from 'react-router-dom';
import { useOfficeLink } from '../contexts/OfficeContext';
import { useAuth } from '../features/auth/useAuth';

export const WelcomePage: React.FC = () => {
  const { user } = useAuth();
  const officeLink = useOfficeLink();
  const isAdmin = user?.role === 'admin';
  return (
    <section className="p-6 max-w-lg mx-auto text-center">
      <h1 className="text-2xl font-bold text-primary mb-4">Bem-vindo ao Judis</h1>
      <p className="text-muted mb-6">
        Para acessar os dados do sistema, você precisa estar vinculado a um escritório.
        {isAdmin ? ' Como administrador, você pode gerenciar usuários e escritórios.' : ''}
      </p>
      {isAdmin && (
        <div className="flex justify-center gap-4">
          <Link to={officeLink('/admin/escritorios')} className="underline text-primary">
            Gerenciar escritórios
          </Link>
          <Link to={officeLink('/admin/usuarios')} className="underline text-primary">
            Gerenciar usuários
          </Link>
        </div>
      )}
    </section>
  );
};