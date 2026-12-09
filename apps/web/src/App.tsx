import React from 'react';
import { Navigate, Route, Routes, useNavigate, useParams } from 'react-router-dom';
import { AuthProvider, useAuth } from './hooks/useAuth';
import { OfficeProvider, useCurrentOffice } from './contexts/OfficeContext';
import { RequireRole } from './components/RequireRole';
import { ConfirmProvider } from './components/ui/useConfirm';
import { Sidebar } from './components/Sidebar';
import { LoginForm } from './components/LoginForm';
import { ProcessoDetalhe } from './components/ProcessoDetalhe';
import { CadastroCliente } from './components/CadastroCliente';
import { CadastroReclamado } from './components/CadastroReclamado';
import { ClienteDetalhe } from './components/ClienteDetalhe';
import { ReclamadoDetalhe } from './components/ReclamadoDetalhe';
import { QueryClientProvider } from '@tanstack/react-query';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';
import { queryClient } from './lib/queryClient';
import { ProcessoList } from './components/ProcessoList';
import { AdminAuditoria } from './components/AdminAuditoria';
import { AdminUsuarios } from './components/AdminUsuarios';
import { AdminEscritorios } from './components/AdminEscritorios';
import { AdminEscritorioForm } from './components/AdminEscritorioForm';
import { AdminVinculos } from './components/AdminVinculos';
import { ClienteList } from './components/ClienteList';
import { ReclamadoList } from './components/ReclamadoList';
import { WelcomePage } from './components/WelcomePage';
import { NoVinculoRedirect } from './components/NoVinculoRedirect';
import Dashboard from './components/Dashboard';
import { RelatoriosPage } from './components/RelatoriosPage';
import { MovimentacaoList } from './components/MovimentacaoList';
import { ToastProvider } from './components/ui/Toast';

const CadastroClientePage: React.FC = () => {
  const navigate = useNavigate();
  return <section className="p-6"><CadastroCliente onCreated={(c) => navigate(`/clientes/${c.id}`)} /></section>;
};

const CadastroReclamadoPage: React.FC = () => {
  const navigate = useNavigate();
  return <section className="p-6"><CadastroReclamado onCreated={(r) => navigate(`/reclamados/${r.id}`)} /></section>;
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
                <Route path="/relatorios" element={<RelatoriosPage />} />
                <Route path="/dashboard" element={<Dashboard />} />
                <Route path="/" element={<Navigate to="/dashboard" replace />} />
                <Route path="*" element={<Navigate to="/dashboard" replace />} />
              </Routes>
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