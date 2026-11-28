/**
 * WelcomePage — Página de boas-vindas para usuários sem vínculo.
 *
 * Exibe mensagem explicando que o usuário precisa ser vinculado a um escritório
 * antes de acessar dados. Link administrativo exclusivo para admin global.
 */
import React from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';

export const WelcomePage: React.FC = () => {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  return (
    <section className="p-6 max-w-lg mx-auto text-center">
      <h1 className="text-2xl font-bold text-blue-900 mb-4">Bem-vindo ao Judis</h1>
      <p className="text-slate-700 mb-6">
        Para acessar os dados do sistema, você precisa estar vinculado a um escritório.
        {isAdmin ? ' Como administrador, você pode gerenciar usuários e escritórios.' : ''}
      </p>
      {isAdmin && (
        <div className="flex justify-center gap-4">
          <Link to="/admin/escritorios" className="underline text-blue-700">
            Gerenciar escritórios
          </Link>
          <Link to="/admin/usuarios" className="underline text-blue-700">
            Gerenciar usuários
          </Link>
        </div>
      )}
    </section>
  );
};
