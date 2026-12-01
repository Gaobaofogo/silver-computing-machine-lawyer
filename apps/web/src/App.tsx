import React from 'react';
import { Navigate, Route, Routes, useNavigate, useParams } from 'react-router-dom';
import { AuthProvider, useAuth } from './hooks/useAuth';
import { OfficeProvider, useCurrentOffice } from './contexts/OfficeContext';
import { RequireRole } from './components/RequireRole';
import { NavBar } from './components/NavBar';
import { Sidebar } from './components/Sidebar';
import { PrototypeSidebar } from './components/prototype/PrototypeSidebar';
import { LoginForm } from './components/LoginForm';
import { ProcessoDetalhe, AreaProcesso, RitoProcesso, StatusProcesso } from './components/ProcessoDetalhe';
import { CadastroCliente } from './components/CadastroCliente';
import { CadastroReclamado } from './components/CadastroReclamado';
import { ClienteDetalhe } from './components/ClienteDetalhe';
import { ReclamadoDetalhe } from './components/ReclamadoDetalhe';
import { apiFetch } from './lib/api';
import { useQuery, QueryClientProvider } from '@tanstack/react-query';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';
import { queryClient } from './lib/queryClient';
import { ProcessoList } from './components/ProcessoList';
import { CriarProcesso } from './components/CriarProcesso';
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
import type { ProcessoResponse } from './types/api';

interface ProcessoDTO {
  id: string;
  numero_processo: string;
  id_area: string;
  id_rito: string;
  status: string;
  valor_causa: string;
  id_cliente?: string;
  id_reclamado?: string;
  data_autua?: string;
  observacao?: string;
}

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
  const { data: processo, error } = useQuery({
    queryKey: ['processo', id],
    queryFn: async () => {
      const body = await apiFetch<ProcessoResponse>(`/processos/${encodeURIComponent(id!)}`);
      return (body?.processo ?? null) as ProcessoDTO | null;
    },
    enabled: !!id,
  });

  if (error) return <p className="p-6">Processo não encontrado.</p>;
  if (!processo) return <p className="p-6">Carregando processo…</p>;
  return (
    <ProcessoDetalhe id={processo.id}
                     numeroProcesso={processo.numero_processo}
                     idArea={processo.id_area as AreaProcesso}
                     idRito={processo.id_rito as RitoProcesso}
                     status={processo.status as StatusProcesso}
                     valorCausa={processo.valor_causa != null ? parseFloat(processo.valor_causa) : undefined}
                     idCliente={processo.id_cliente}
                     idReclamado={processo.id_reclamado}
                     dataAutua={processo.data_autua}
                     observacao={processo.observacao}
    />
  );
};

function AppLayout({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  if (!user) return <>{children}</>;
  return (
    <div className="min-h-screen flex bg-background">
      <Sidebar />
      <div className="flex-1 flex flex-col min-w-0 lg:ml-0">
        <main className="flex-1 p-4 md:p-6 lg:p-8 pt-20 lg:pt-8">
          {children}
        </main>
      </div>
    </div>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <OfficeProvider>
          <NavBar />
          <AppLayout>
            <NoVinculoRedirect>
              <Routes>
                <Route path="/login" element={<LoginForm />} />
                <Route path="/welcome" element={<WelcomePage />} />
                <Route path="/processos" element={<ProcessoList />} />
                <Route path="/processos/novo" element={<RequireRole roles={['admin', 'advogado']}><CriarProcesso /></RequireRole>} />
                <Route path="/processos/:id" element={<ProcessoDetalhePage />} />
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
                <Route path="/dashboard" element={<Dashboard />} />
                <Route path="/" element={<Navigate to="/dashboard" replace />} />
                <Route path="*" element={<Navigate to="/dashboard" replace />} />
              </Routes>
            </NoVinculoRedirect>
            <Routes>
              <Route path="/prototype/sidebar" element={<PrototypeSidebar />} />
            </Routes>
          </AppLayout>
        </OfficeProvider>
      </AuthProvider>
      {import.meta.env.DEV && <ReactQueryDevtools initialIsOpen={false} />}
    </QueryClientProvider>
  );
}

export default App;