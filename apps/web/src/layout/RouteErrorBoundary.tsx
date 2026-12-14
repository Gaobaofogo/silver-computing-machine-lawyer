// RouteErrorBoundary — captura um erro ao renderizar a tela atual e mostra um aviso no
// lugar dela, mantendo a Sidebar. Sem isso, um erro em qualquer tela desmontava o app
// inteiro (página em branco). Trocar de rota limpa o erro.
import React from 'react';
import { useLocation } from 'react-router-dom';

interface BoundaryProps {
  children: React.ReactNode;
}

interface BoundaryState {
  failed: boolean;
}

class Boundary extends React.Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { failed: false };

  static getDerivedStateFromError(): BoundaryState {
    return { failed: true };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo) {
    console.error('Erro ao renderizar a tela:', error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <section role="alert" className="p-6 space-y-2">
        <h1 className="text-2xl font-bold text-primary">Não foi possível exibir esta tela.</h1>
        <p className="text-muted">Recarregue a página ou escolha outra opção no menu.</p>
      </section>
    );
  }
}

export const RouteErrorBoundary: React.FC<BoundaryProps> = ({ children }) => {
  const { pathname } = useLocation();
  return <Boundary key={pathname}>{children}</Boundary>;
};
