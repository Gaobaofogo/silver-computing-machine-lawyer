// Sidebar — layout lateral fixo com estilo Apple HIG (glass effect, rounded corners, shadow).
// Substitui o antigo Sidebar e o NavBar (desktop + mobile sidebar unificado).
// Recebe children (conteúdo das rotas) e os renderiza dentro da área principal.
import React, { useState } from 'react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../features/auth/useAuth';
import { useCurrentOffice, type Office, type Vinculo } from '../contexts/OfficeContext';
import { controlClass } from '../fields';
import { escritorioLogoSrc } from '../lib/escritorioLogo';
import { Badge } from '../ui/Badge';
import {
  ActivityIcon,
  BriefcaseIcon,
  BuildingIcon,
  DashboardIcon,
  FolderIcon,
  LinkIcon,
  ScalesIcon,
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

const PAPEL_LABEL: Record<Vinculo['role'], string> = {
  advogado: 'Advogado',
  assistente: 'Assistente',
};

/** Nome do Escritório na sidebar (cartão e seletor): nome fantasia → razão social → id. */
const officeDisplayName = (office: Office): string =>
  office.nome_fantasia || office.razao_social || office.escritorio_id;

const LOGO_SQUARE = 'h-14 w-14 shrink-0 rounded-lg border border-border bg-card';

/** Quadrado do logo: a imagem do Escritório ou, sem logo, a balança. */
const OfficeLogo: React.FC<{ src: string | null; officeName: string }> = ({ src, officeName }) => {
  // Guarda a URL que falhou, não um booleano: outra URL (troca de Escritório, logo novo) tenta de novo.
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (src && src !== failedSrc) {
    return (
      <img
        src={src}
        alt={`Logo de ${officeName}`}
        onError={() => setFailedSrc(src)}
        className={`${LOGO_SQUARE} object-contain p-1`}
      />
    );
  }
  return (
    <div
      role="img"
      aria-label={`${officeName || 'Escritório'} sem logo`}
      className={`${LOGO_SQUARE} flex items-center justify-center text-primary`}
    >
      <ScalesIcon className="h-8 w-8" />
    </div>
  );
};

export const Sidebar: React.FC<SidebarProps> = ({ children }) => {
  // Todos os hooks antes de qualquer return condicional (regras de hooks).
  const { user } = useAuth();
  const { offices, currentOffice, currentVinculo, loading: officeLoading, setCurrentOffice } =
    useCurrentOffice();
  if (!user) return <>{children}</>;

  const isAdmin = user.role === 'admin';
  const officeName = currentOffice ? officeDisplayName(currentOffice) : '';
  const logoSrc = escritorioLogoSrc(currentOffice);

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
          <OfficeLogo src={logoSrc} officeName={officeName} />
          <select
            aria-label="Selecionar escritório"
            value={currentOffice?.escritorio_id ?? (offices.length > 0 ? offices[0].escritorio_id : '')}
            onChange={(e) => setCurrentOffice(e.target.value)}
            className={controlClass}
          >
            {offices.length === 0 ? (
              <option value="">Escolho o escritorio</option>
            ) : null}
            {offices.map((o) => (
              <option key={o.escritorio_id} value={o.escritorio_id}>
                {officeDisplayName(o)}
              </option>
            ))}
          </select>
          <div className="flex flex-wrap gap-2">
            <Badge tone="info">{currentVinculo ? PAPEL_LABEL[currentVinculo.role] : 'Sem vínculo'}</Badge>
            {isAdmin && <Badge tone="neutral">Admin</Badge>}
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
