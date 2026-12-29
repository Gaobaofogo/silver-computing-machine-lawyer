import React from 'react';
import { Navigate, Outlet, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { AuthProvider, useAuth } from './features/auth/useAuth';
import { OfficeProvider, useCurrentOffice } from './contexts/OfficeContext';
import { RequireRole } from './layout/RequireRole';
import { ConfirmProvider } from './ui/useConfirm';
import { Sidebar } from './layout/Sidebar';
import { LoginForm } from './features/auth/LoginForm';
import { ProcessoDetalhe } from './features/processos/ProcessoDetalhe';
import { ClienteDetalhe } from './features/clientes/ClienteDetalhe';
import { ReclamadoDetalhe } from './features/reclamados/ReclamadoDetalhe';
import { QueryClientProvider } from '@tanstack/react-query';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';
import { queryClient } from './lib/queryClient';
import { NOVO_PARAM } from './lib/addressParams';
import { VINCULO_PAPEL_OPTIONS } from './lib/format';
import { ProcessoList } from './features/processos/ProcessoList';
import { AdminAuditoria } from './features/admin/AdminAuditoria';
import { AdminUsuarios } from './features/admin/AdminUsuarios';
import { AdminEscritorios } from './features/admin/AdminEscritorios';
import { AdminEscritorioForm } from './features/admin/AdminEscritorioForm';
import { ClienteList } from './features/clientes/ClienteList';
import { ReclamadoList } from './features/reclamados/ReclamadoList';
import { WelcomePage } from './layout/WelcomePage';
import { TabbedPage } from './layout/TabbedPage';
import { ActiveOfficeScreen } from './layout/ActiveOfficeScreen';
import { NoVinculoRedirect } from './layout/NoVinculoRedirect';
import { RouteErrorBoundary } from './layout/RouteErrorBoundary';
import Dashboard from './features/dashboard/Dashboard';
import { MovimentacaoList } from './features/movimentos/MovimentacaoList';
import { PublicacaoDetalhe } from './features/publicacoes/PublicacaoDetalhe';
import { PublicacaoList } from './features/publicacoes/PublicacaoList';
import { ToastProvider } from './ui/Toast';

const ClienteDetalhePage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  if (!id) return <Navigate to="/processos" replace />;
  return <ClienteDetalhe id={id} />;
};

const ReclamadoDetalhePage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  if (!id) return <Navigate to="/processos" replace />;
  return <ReclamadoDetalhe id={id} />;
};

// Relatórios was merged into Processos: old links keep their filters (same URL keys).
const RelatoriosRedirect: React.FC = () => {
  const { search } = useLocation();
  return <Navigate to={{ pathname: '/processos', search }} replace />;
};

// The old form pages are now a dialog over the list, opened by ?novo=1.
const NovoRedirect: React.FC<{ to: string }> = ({ to }) => {
  const { search } = useLocation();
  const params = new URLSearchParams(search);
  params.set(NOVO_PARAM, '1');
  return <Navigate to={{ pathname: to, search: params.toString() }} replace />;
};

// Vínculos was merged into Usuários: the old papel filter becomes "Neste escritório".
const VinculosRedirect: React.FC = () => {
  const { search } = useLocation();
  const params = new URLSearchParams(search);
  const role = params.get('role') ?? '';
  params.delete('role');
  params.delete('page');
  params.set('vinculo', VINCULO_PAPEL_OPTIONS.some(({ value }) => value === role) ? role : 'vinculados');
  return <Navigate to={{ pathname: '/admin/usuarios', search: params.toString() }} replace />;
};

const ProcessoDetalhePage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  if (!id) return <Navigate to="/processos" replace />;
  return <ProcessoDetalhe key={id} id={id} />;
};

const PublicacaoDetalhePage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  if (!id) return <Navigate to="/publicacoes" replace />;
  return <PublicacaoDetalhe key={id} id={id} />;
};

const PROCESSOS_TABS = [
  { label: 'Processos', path: '/processos' },
  { label: 'Movimentações', path: '/movimentacoes' },
];
const PARTES_TABS = [
  { label: 'Clientes', path: '/clientes' },
  { label: 'Reclamados', path: '/reclamados' },
];

function AppLayout({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  if (!user) return <>{children}</>;
  return (
    <Sidebar>{children}</Sidebar>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
      <AuthProvider>
        <OfficeProvider>
          <AppLayout>
            <ActiveOfficeScreen>
            {/* Dentro da tela do Escritório: trocar de Escritório cancela a confirmação aberta. */}
            <ConfirmProvider>
            <NoVinculoRedirect>
              <Routes>
                <Route element={<TabbedPage title="Processos" tabs={PROCESSOS_TABS} />}>
                  <Route path="/processos" element={<ProcessoList />} />
                  <Route path="/movimentacoes" element={<MovimentacaoList />} />
                </Route>
                <Route element={<TabbedPage title="Partes" tabs={PARTES_TABS} />}>
                  <Route path="/clientes" element={<ClienteList />} />
                  <Route path="/reclamados" element={<ReclamadoList />} />
                </Route>
                {/* As demais telas, cada uma montada de novo a cada caminho. */}
                <Route element={<RouteErrorBoundary><Outlet /></RouteErrorBoundary>}>
                <Route path="/login" element={<LoginForm />} />
                <Route path="/welcome" element={<WelcomePage />} />
                <Route path="/processos/novo" element={<NovoRedirect to="/processos" />} />
                <Route path="/processos/:id" element={<ProcessoDetalhePage />} />
                <Route path="/clientes/novo" element={<NovoRedirect to="/clientes" />} />
                <Route path="/clientes/:id" element={<ClienteDetalhePage />} />
                <Route path="/reclamados/novo" element={<NovoRedirect to="/reclamados" />} />
                <Route path="/reclamados/:id" element={<ReclamadoDetalhePage />} />
                <Route path="/publicacoes" element={<PublicacaoList />} />
                <Route path="/publicacoes/:id" element={<PublicacaoDetalhePage />} />
                <Route path="/admin/auditoria" element={<RequireRole roles={['admin']}><AdminAuditoria /></RequireRole>} />
                <Route path="/admin/usuarios" element={<RequireRole roles={['admin']}><AdminUsuarios /></RequireRole>} />
                <Route path="/admin/escritorios" element={<RequireRole roles={['admin']}><AdminEscritorios /></RequireRole>} />
                <Route path="/admin/escritorios/new" element={<RequireRole roles={['admin']}><AdminEscritorioForm /></RequireRole>} />
                <Route path="/admin/escritorios/:id/edit" element={<RequireRole roles={['admin']}><AdminEscritorioForm /></RequireRole>} />
                <Route path="/admin/vinculos" element={<RequireRole roles={['admin']}><VinculosRedirect /></RequireRole>} />
                <Route path="/relatorios" element={<RelatoriosRedirect />} />
                <Route path="/dashboard" element={<Dashboard />} />
                <Route path="/" element={<Navigate to="/dashboard" replace />} />
                <Route path="*" element={<Navigate to="/dashboard" replace />} />
                </Route>
              </Routes>
            </NoVinculoRedirect>
            </ConfirmProvider>
            </ActiveOfficeScreen>
          </AppLayout>
        </OfficeProvider>
      </AuthProvider>
      </ToastProvider>
      {import.meta.env.DEV && <ReactQueryDevtools initialIsOpen={false} />}
    </QueryClientProvider>
  );
}

export default App;