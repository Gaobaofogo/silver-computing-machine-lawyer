// Sidebar — layout lateral fixo com estilo Apple HIG (glass effect, rounded corners, shadow).
// Substitui o antigo Sidebar e o NavBar (desktop + mobile sidebar unificado).
// Recebe children (conteúdo das rotas) e os renderiza dentro da área principal.
import React from 'react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../features/auth/useAuth';
import { useCurrentOffice } from '../contexts/OfficeContext';
import { controlClass } from '../fields';
import {
  ActivityIcon,
  BriefcaseIcon,
  BuildingIcon,
  DashboardIcon,
  FolderIcon,
  LinkIcon,
  ShieldIcon,
  UserIcon,
  UsersIcon,
} from './icons';

interface SidebarProps {
  children: React.ReactNode;
}

const NAV_LINKS: ReadonlyArray<{
  path: string;
  label: string;
  icon: React.FC<{ className?: string }>;
  admin?: boolean;
}> = [
  { path: '/dashboard', label: 'Dashboard', icon: DashboardIcon },
  { path: '/processos', label: 'Processos', icon: FolderIcon },
  { path: '/movimentacoes', label: 'Movimentações', icon: ActivityIcon },
  { path: '/clientes', label: 'Clientes', icon: UserIcon },
  { path: '/reclamados', label: 'Reclamados', icon: BuildingIcon },
  { path: '/admin/escritorios', label: 'Escritórios', icon: BriefcaseIcon, admin: true },
  { path: '/admin/auditoria', label: 'Auditoria', icon: ShieldIcon, admin: true },
  { path: '/admin/usuarios', label: 'Usuários', icon: UsersIcon, admin: true },
  { path: '/admin/vinculos', label: 'Vínculos', icon: LinkIcon, admin: true },
];

// Destaque do link: o link ativo usa exatamente os tokens do hover (ficam lado a lado para
// não divergirem). Strings literais porque o Tailwind só gera classes que lê no código-fonte.
const HIGHLIGHT = {
  hover: 'hover:bg-primary/5 hover:text-primary',
  active: 'bg-primary/5 text-primary',
} as const;
const NAV_LINK_BASE =
  'flex items-center gap-3 px-3 py-2 rounded-lg font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  `${NAV_LINK_BASE} ${HIGHLIGHT.hover} ${isActive ? HIGHLIGHT.active : 'text-text'}`;

export const Sidebar: React.FC<SidebarProps> = ({ children }) => {
  // Todos os hooks antes de qualquer return condicional (regras de hooks).
  const { user } = useAuth();
  const { offices, currentOffice, currentVinculo, loading: officeLoading, setCurrentOffice } =
    useCurrentOffice();
  if (!user) return <>{children}</>;

  const role = currentVinculo?.role ?? 'sem vinculo';
  const isAdmin = user.role === 'admin';

  if (officeLoading) {
    return (
      <>
        <div className="flex items-center gap-2 mb-6 p-4">
          <span className="text-xl font-bold text-primary">Judis</span>
        </div>
        <div className="min-h-screen p-6 text-muted text-center">Carregando escritórios...</div>
      </>
    );
  }

  return (
    <div className="flex h-screen overflow-hidden">
      <aside className="w-64 flex flex-col bg-card/80 backdrop-blur-sm border-r border-border shadow-sm p-4">
        <div className="flex items-center gap-2 mb-6">
          <span className="text-xl font-bold text-primary">Judis</span>
        </div>

        <div className="mb-6 space-y-3">
          <div className="text-xs font-semibold uppercase tracking-wider text-muted mb-2">
            Escritorio
          </div>
          <select
            value={currentOffice?.escritorio_id ?? (offices.length > 0 ? offices[0].escritorio_id : '')}
            onChange={(e) => setCurrentOffice(e.target.value)}
            className={controlClass}
          >
            {offices.length === 0 ? (
              <option value="">Escolho o escritorio</option>
            ) : null}
            {offices.map((o) => (
              <option key={o.escritorio_id} value={o.escritorio_id}>
                {o.nome_fantasia || o.escritorio_id}
              </option>
            ))}
          </select>
        </div>

        <div className="mb-6">
          <div className="text-xs font-semibold uppercase text-muted mb-2">
            Role no escritorio
          </div>
          <div className="bg-primary/10 border border-primary/20 px-2 py-1 rounded text-primary text-xs text-center">
            Role: {role}
          </div>
        </div>

        <nav className="space-y-2">
          {NAV_LINKS.filter((l) => !l.admin || isAdmin).map(({ path, label, icon: Icon }) => (
            <NavLink key={path} to={path} className={navLinkClass}>
              <Icon className="h-5 w-5 shrink-0" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
      </aside>

      <main className="flex-1 overflow-y-auto bg-background p-6">
        {children}
      </main>
    </div>
  );
};
