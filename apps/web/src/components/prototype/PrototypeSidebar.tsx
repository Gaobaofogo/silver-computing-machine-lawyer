// PROTOTYPE - codigo descartavel para avaliar layouts da barra lateral esquerda.
// Nenhuma dessas versoes deve ir direto pra main. Apenas a variante A está presente.

import React from 'react';
import { Link } from 'react-router-dom';
import { useCurrentOffice } from '../../contexts/OfficeContext';

const NAV_LINKS = [
  { path: '/processos', label: 'Processos' },
  { path: '/clientes', label: 'Clientes' },
  { path: '/reclamados', label: 'Reclamados' },
  { path: '/admin/auditoria', label: 'Auditoria', admin: true },
  { path: '/admin/usuarios', label: 'Usuarios', admin: true },
  { path: '/admin/vinculos', label: 'Vinculos', admin: true },
] as const;

interface VariantProps {
  offices: import('../../contexts/OfficeContext').Office[];
  currentOffice: import('../../contexts/OfficeContext').Office | null;
  currentVinculo: import('../../contexts/OfficeContext').Vinculo | null;
  setCurrentOffice: (id: string) => Promise<void>;
}

function OfficeDropdown({ offices, currentOffice, setCurrentOffice }: VariantProps) {
  return (
    <select
      defaultValue={currentOffice?.id ?? ''}
      onChange={(e) => setCurrentOffice(e.target.value)}
      className="w-full rounded-lg border border-gray border-gray-light px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
    >
      <option value="">Escolho o escritorio</option>
      {offices.map((o) => (
        <option key={o.id} value={o.id}>
          {o.nome_fantasia || o.id}
        </option>
      ))}
    </select>
  );
}

function RoleBadge({ currentVinculo }: VariantProps) {
  const role = currentVinculo?.role ?? 'sem vinculo';
  return (
    <div className="px-2 py-1 rounded bg-primary/10 text-primary text-xs border border-primary/20 text-center">
      Role: {role}
    </div>
  );
}

function SidebarVariantA(props: VariantProps) {
  const { offices, currentOffice, currentVinculo, setCurrentOffice } = props;
  const role = currentVinculo?.role ?? 'sem vinculo';

  return (
    <div className="flex h-screen overflow-hidden">
      <aside className="w-64 flex flex-col bg-white/80 backdrop-blur-sm border-r border-gray shadow-sm p-4">
        <div className="flex items-center gap-2 mb-6">
          <span className="text-xl font-bold text-primary">Judis</span>
        </div>

        <div className="mb-6 space-y-3">
          <div className="text-xs font-semibold text-uppercase tracking-wider text-muted mb-2">
            Escritorio
          </div>
          <OfficeDropdown
            offices={offices}
            currentOffice={currentOffice}
            setCurrentOffice={setCurrentOffice}
          />
        </div>

        <div className="mb-6">
          <div className="text-xs font-semibold text-uppercase text-muted mb-2">
            Role no escritorio
          </div>
          <div className="bg-primary/10 border border-primary/20 px-2 py-1 rounded text-primary text-xs text-center">
            Role: {role}
          </div>
        </div>

        <nav className="space-y-2">
          {NAV_LINKS.map((link) => (
            <Link
              key={link.path}
              to={link.path}
              className={`block px-3 py-2 rounded-lg hover:bg-primary/5 hover:text-primary transition-colors ${
                link.admin ? 'text-muted' : 'text-primary font-medium'
              }`}
            >
              {link.label}
            </Link>
          ))}
        </nav>
      </aside>

      <main className="flex-1 overflow-y-auto bg-background p-6">
        <h1 className="text-2xl font-bold text-primary mb-4">Conteudo principal</h1>
        <p className="text-muted">Variante A: sidebar larga fixa, escritorio em dropdown, role dedicado, estilo Apple HIG.</p>
      </main>
    </div>
  );
}

export const PrototypeSidebar: React.FC = () => {
  const { offices, currentOffice, currentVinculo, loading: officeLoading, setCurrentOffice } = useCurrentOffice();

  if (officeLoading) {
    return <div className="min-h-screen p-6 text-muted text-center">Carregando escritorios...</div>;
  }

  const props: VariantProps = {
    offices,
    currentOffice,
    currentVinculo,
    setCurrentOffice,
  };

  return (
    <div className="relative">
      <div className="absolute top-4 left-4 z-50 px-3 py-1 rounded bg-background border border-border shadow-sm">
        <span className="text-sm text-muted">Prototipo - barra lateral esquerda (Variante A)</span>
      </div>

      <SidebarVariantA {...props} />
    </div>
  );
};

export default PrototypeSidebar;
