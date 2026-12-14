import React from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { AuthProvider, useAuth } from './features/auth/useAuth';
import { OfficeProvider, useCurrentOffice } from './contexts/OfficeContext';
import { RequireRole } from './layout/RequireRole';
import { ConfirmProvider } from './ui/useConfirm';
import { Sidebar } from './layout/Sidebar';
import { LoginForm } from './features/auth/LoginForm';
import { ProcessoDetalhe } from './features/processos/ProcessoDetalhe';
import { CadastroCliente } from './features/clientes/CadastroCliente';
import { CadastroReclamado } from './features/reclamados/CadastroReclamado';
import { ClienteDetalhe } from './features/clientes/ClienteDetalhe';
import { ReclamadoDetalhe } from './features/reclamados/ReclamadoDetalhe';
import { QueryClientProvider } from '@tanstack/react-query';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';
import { queryClient } from './lib/queryClient';
import { ProcessoList } from './features/processos/ProcessoList';
import { AdminAuditoria } from './features/admin/AdminAuditoria';
import { AdminUsuarios } from './features/admin/AdminUsuarios';
import { AdminEscritorios } from './features/admin/AdminEscritorios';
import { AdminEscritorioForm } from './features/admin/AdminEscritorioForm';
import { AdminVinculos } from './features/admin/AdminVinculos';
import { ClienteList } from './features/clientes/ClienteList';
import { ReclamadoList } from './features/reclamados/ReclamadoList';
import { WelcomePage } from './layout/WelcomePage';
import { NoVinculoRedirect } from './layout/NoVinculoRedirect';
import { RouteErrorBoundary } from './layout/RouteErrorBoundary';
import Dashboard from './features/dashboard/Dashboard';
import { MovimentacaoList } from './features/movimentos/MovimentacaoList';
import { ToastProvider } from './ui/Toast';

const CadastroClientePage: React.FC = () => {
  const navigate = useNavigate();
  return <section className="p-6"><CadastroCliente onCreated={(c) => navigate(`/clientes/${c.cliente_id}`)} /></section>;
};

const CadastroReclamadoPage: React.FC = () => {
  const navigate = useNavigate();
  return <section className="p-6"><CadastroReclamado onCreated={(r) => navigate(`/reclamados/${r.reclamado_id}`)} /></section>;
};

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

// Relatórios foi absorvido por Processos: links antigos mantêm os filtros (mesmas chaves na URL).
const RelatoriosRedirect: React.FC = () => {
  const { search } = useLocation();
  return <Navigate to={{ pathname: '/processos', search }} replace />;
};

const ProcessoDetalhePage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  if (!id) return <Navigate to="/processos" replace />;
  return <ProcessoDetalhe key={id} id={id} />;
};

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
      <ConfirmProvider>
      <AuthProvider>
        <OfficeProvider>
          <AppLayout>
            <NoVinculoRedirect>
              <RouteErrorBoundary>
              <Routes>
                <Route path="/login" element={<LoginForm />} />
                <Route path="/welcome" element={<WelcomePage />} />
                <Route path="/processos" element={<ProcessoList />} />
                <Route path="/processos/novo" element={<Navigate to="/processos?novo=1" replace />} />
                <Route path="/processos/:id" element={<ProcessoDetalhePage />} />
                <Route path="/movimentacoes" element={<MovimentacaoList />} />
                <Route path="/clientes" element={<ClienteList />} />
                <Route path="/clientes/novo" element={<RequireRole roles={['admin', 'advogado']}><CadastroClientePage /></RequireRole>} />
                <Route path="/clientes/:id" element={<ClienteDetalhePage />} />
                <Route path="/reclamados" element={<ReclamadoList />} />
                <Route path="/reclamados/novo" element={<RequireRole roles={['admin', 'advogado']}><CadastroReclamadoPage /></RequireRole>} />
                <Route path="/reclamados/:id" element={<ReclamadoDetalhePage />} />
                <Route path="/admin/auditoria" element={<RequireRole roles={['admin']}><AdminAuditoria /></RequireRole>} />
                <Route path="/admin/usuarios" element={<RequireRole roles={['admin']}><AdminUsuarios /></RequireRole>} />
                <Route path="/admin/escritorios" element={<RequireRole roles={['admin']}><AdminEscritorios /></RequireRole>} />
                <Route path="/admin/escritorios/new" element={<RequireRole roles={['admin']}><AdminEscritorioForm /></RequireRole>} />
                <Route path="/admin/escritorios/:id/edit" element={<RequireRole roles={['admin']}><AdminEscritorioForm /></RequireRole>} />
                <Route path="/admin/vinculos" element={<RequireRole roles={['admin']}><AdminVinculos /></RequireRole>} />
                <Route path="/relatorios" element={<RelatoriosRedirect />} />
                <Route path="/dashboard" element={<Dashboard />} />
                <Route path="/" element={<Navigate to="/dashboard" replace />} />
                <Route path="*" element={<Navigate to="/dashboard" replace />} />
              </Routes>
              </RouteErrorBoundary>
            </NoVinculoRedirect>
          </AppLayout>
        </OfficeProvider>
      </AuthProvider>
      </ConfirmProvider>
      </ToastProvider>
      {import.meta.env.DEV && <ReactQueryDevtools initialIsOpen={false} />}
    </QueryClientProvider>
  );
}

export default App;