// PROTOTYPE - codigo descartavel para avaliar layouts da barra lateral esquerda.
// Nenhuma dessas versoes deve ir direto pra main. Variantes trocadas via ?variant=
// na URL e barra flutuante inferior.
import React from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useCurrentOffice } from '../../contexts/OfficeContext';
import { PrototypeSwitcher } from './PrototypeSwitcher';

const VARIANTS = ['A', 'B', 'C'] as const;
type Variant = (typeof VARIANTS)[number];

const NAV_LINKS = [
  { path: '/processos', label: 'Processos' },
  { path: '/clientes', label: 'Clientes' },
  { path: '/reclamados', label: 'Reclamados' },
  { path: '/admin/auditoria', label: 'Auditoria', admin: true },
  { path: '/admin/usuarios', label: 'Usuarios', admin: true },
  { path: '/admin/vinculos', label: 'Vinculos', admin: true },
] as const;

// ---------------- Variantes ----------------

interface VariantProps {
  offices: import('../contexts/OfficeContext').Office[];
  currentOffice: import('../contexts/OfficeContext').Office | null;
  currentVinculo: import('../contexts/OfficeContext').Vinculo | null;
  setCurrentOffice: (id: string) => Promise<void>;
}

function OfficeDropdown({ offices, currentOffice, setCurrentOffice }: VariantProps) {
  return (
    <select
      defaultValue={currentOffice?.id ?? ''}
      onChange={(e) => setCurrentOffice(e.target.value)}
      className="w-full rounded border border-border px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary"
    >
      <option value="">Escolha o escritorio</option>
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

// VARIANTE A: barra lateral fixa e larga, dropdown do escritorio no topo,
// area dedicada ao role abaixo. Navegacao empilhada verticalmente.
function VariantA(props: VariantProps) {
  return (
    <div className="flex h-screen overflow-hidden">
      <aside className="w-64 flex flex-col bg-card border-r border-border p-4">
        <div className="flex items-center gap-2 mb-6">
          <span className="text-xl font-bold text-primary">Judis</span>
        </div>

        <div className="mb-6 space-y-3">
          <div className="text-xs font-semibold text-muted uppercase tracking-wider">
            Escritorio
          </div>
          <OfficeDropdown {...props} />
        </div>

        <div className="mb-6">
          <div className="text-xs font-semibold text-muted uppercase tracking-wider mb-2">
            Role no escritorio
          </div>
          <RoleBadge {...props} />
        </div>

        <nav className="space-y-2">
          {NAV_LINKS.map((link) => {
            if (link.admin && !(typeof window !== 'undefined' && false)) {
              // admin links render in all variants for layout purposes
            }
            return (
              <Link
                key={link.path}
                to={link.path}
                className={`block px-3 py-2 rounded ${
                  link.admin ? 'text-muted' : 'text-primary font-medium hover:bg-primary/5 hover:text-primary'
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>
      </aside>

      <main className="flex-1 overflow-y-auto bg-background p-6">
        <h1 className="text-2xl font-bold text-primary mb-4">Conteudo principal</h1>
        <p className="text-muted">Variante A: sidebar larga fixa, escritorio em dropdown, role dedicado.</p>
      </main>
    </div>
  );
}

// VARIANTE B: rail estreita de icones so (sem texto ate passar o mouse),
// dropdown de escritorio como botao compacto dentro do proprio rail,
// role como pequena badge fixa na base.
function VariantB(props: VariantProps) {
  return (
    <div className="flex h-screen overflow-hidden">
      <aside className="w-16 flex flex-col bg-card border-r border-border p-2 relative">
        <div className="flex flex-col items-center gap-4 py-2 mb-auto">
          <span className="text-lg">J</span>
          {NAV_LINKS.map((link) => (
            <button
              key={link.path}
              className="w-8 h-8 rounded flex items-center justify-center hover:bg-primary/5"
            >
              {link.label.charAt(0)}
            </button>
          ))}
        </div>

        <div className="absolute bottom-0 left-0 right-0 p-2 bg-card border-t border-border">
          <OfficeDropdown {...props} />
          <div className="mt-2">
            <RoleBadge {...props} />
          </div>
        </div>
      </aside>

      <main className="flex-1 overflow-y-auto bg-background p-6">
        <h1 className="text-2xl font-bold text-primary mb-4">Conteudo principal</h1>
        <p className="text-muted">
          Variante B: rail estreita de icones, controles no canto inferior da aba, navegacao na lateral.
        </p>
      </main>
    </div>
  );
}

// VARIANTE C: sem aba lateral. Navegacao como barra inferior (bottom nav),
// dropdown de escritorio no canto superior direito, role como pill ao lado.
function VariantC(props: VariantProps) {
  return (
    <div className="flex flex-col h-screen overflow-hidden">
      <header className="h-16 border-b border-border bg-background flex items-center justify-between px-6 z-10">
        <span className="text-xl font-bold text-primary">Judis</span>
        <div className="flex items-center gap-4">
          <OfficeDropdown {...props} />
          <div className="text-sm font-medium text-muted">Role: {props.currentVinculo?.role ?? '-'}</div>
        </div>
      </header>

      <main className="flex-1 overflow-y-auto bg-background p-6">
        <h1 className="text-2xl font-bold text-primary mb-4">Conteudo principal</h1>
        <p className="text-muted">
          Variante C: nenhuma aba lateral. Navegacao inferior, escritorio e role no topo direito.
        </p>
      </main>

      <nav className="h-14 border-t border-border bg-card flex items-center justify-center gap-8 p-2 z-10">
        {NAV_LINKS.map((link) => (
          <button
            key={link.path}
            className="flex flex-col items-center gap-1 px-2 py-1 text-xs text-muted hover:text-primary"
          >
            <span className="w-6 h-6 rounded-full bg-primary/10 flex items-center justify-center border border-primary/20">
              {link.label.charAt(0)}
            </span>
            {link.label.charAt(0)}
          </button>
        ))}
      </nav>
    </div>
  );
}

export const PrototypeSidebar: React.FC = () => {
  const [searchParams] = useSearchParams();
  const variant = (searchParams.get('variant') as Variant | null) ?? 'A';
  const navigate = useNavigate();

  const { offices, currentOffice, currentVinculo, loading: officeLoading, setCurrentOffice } = useCurrentOffice();

  const setVariant = (next: Variant) => navigate(`/prototype/sidebar?variant=${next}`);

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
        <span className="text-sm text-muted">Prototipo - barra lateral esquerda</span>
      </div>

      {variant === 'A' && <VariantA {...props} />}
      {variant === 'B' && <VariantB {...props} />}
      {variant === 'C' && <VariantC {...props} />}

      <PrototypeSwitcher variants={VARIANTS} current={variant} onChange={setVariant} />
    </div>
  );
};

export default PrototypeSidebar;
