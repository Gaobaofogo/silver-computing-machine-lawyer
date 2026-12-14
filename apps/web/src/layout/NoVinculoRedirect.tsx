/**
 * NoVinculoRedirect — redireciona usuário autenticado sem vínculo para /welcome.
 *
 * Quando o usuário está autenticado mas não possui vínculo com nenhum escritório
 * (currentOffice é null e offices vazio), ele é redirecionado para /welcome.
 * Mantém a rota atual quando há vínculo válido (renderiza children).
 */
import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useCurrentOffice } from '../contexts/OfficeContext';
import { useAuth } from '../features/auth/useAuth';

interface NoVinculoRedirectProps {
  children?: React.ReactNode;
}

export const NoVinculoRedirect: React.FC<NoVinculoRedirectProps> = ({ children }) => {
  const { user, loading: authLoading } = useAuth();
  const { offices, loading: officeLoading } = useCurrentOffice();
  const { pathname } = useLocation();

  // Ainda carregando: não bloqueia a renderização do child — permite que a
  // rota protegida (ex.: /welcome) renderize conteúdo baseline imediatamente
  // enquanto auth (/me) e office (/vinculos) resolvem (ACR-5/6).
  if (authLoading || officeLoading) {
    return <>{children}</>;
  }

  // Não autenticado: deixa a rota de login lidar com isso
  if (!user) {
    return <>{children}</>;
  }

  // Sem vínculo: redireciona para /welcome
  // (já em /welcome: renderiza a página; um Navigate para a própria rota deixaria o conteúdo em branco)
  if ((!offices || offices.length === 0) && pathname !== '/welcome') {
    return <Navigate to="/welcome" replace />;
  }

  return <>{children}</>;
};
