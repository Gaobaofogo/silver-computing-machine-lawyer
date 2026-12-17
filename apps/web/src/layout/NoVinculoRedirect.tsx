/**
 * NoVinculoRedirect — redireciona usuário autenticado sem vínculo para /welcome.
 *
 * "Sem vínculo" vem dos vínculos do usuário (GET /vinculos/me → currentVinculo),
 * não da lista de escritórios carregados: um vínculo cujo GET /escritorios/{id}
 * falhou continua sendo vínculo, e mandar o usuário para /welcome o prenderia
 * lá em toda navegação. Com vínculo, renderiza a rota atual (children).
 *
 * Se os próprios vínculos não carregaram, não se sabe se há algum: fica no mesmo
 * endereço e oferece tentar de novo.
 */
import React, { useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useCurrentOffice } from '../contexts/OfficeContext';
import { useAuth } from '../features/auth/useAuth';
import { Button } from '../ui/Button';

interface NoVinculoRedirectProps {
  children?: React.ReactNode;
}

const VinculosLoadError: React.FC<{ retry: () => Promise<void> }> = ({ retry }) => {
  const [retrying, setRetrying] = useState(false);
  const onRetry = async () => {
    setRetrying(true);
    await retry();
    setRetrying(false);
  };
  return (
    <section role="alert" className="p-6 space-y-4">
      <h1 className="text-2xl font-bold text-primary">Não foi possível carregar seus vínculos.</h1>
      <p className="text-muted">Sem eles não dá para saber em qual escritório abrir esta tela.</p>
      <Button type="button" variant="primary" disabled={retrying} aria-busy={retrying} onClick={() => void onRetry()}>
        Tentar novamente
      </Button>
    </section>
  );
};

export const NoVinculoRedirect: React.FC<NoVinculoRedirectProps> = ({ children }) => {
  const { user, loading: authLoading } = useAuth();
  const { currentVinculo, loading: officeLoading, error, refresh } = useCurrentOffice();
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

  // Vínculos desconhecidos. Em /login o formulário continua: dá para entrar com outro usuário.
  if (!currentVinculo && error) {
    return pathname === '/login' ? <>{children}</> : <VinculosLoadError retry={refresh} />;
  }

  // Sem vínculo: redireciona para /welcome
  // (já em /welcome: renderiza a página; um Navigate para a própria rota deixaria o conteúdo em branco)
  if (!currentVinculo && pathname !== '/welcome') {
    return <Navigate to="/welcome" replace />;
  }

  return <>{children}</>;
};
